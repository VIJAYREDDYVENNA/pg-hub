package com.hostelmanagement.resident;

import com.fasterxml.jackson.databind.JsonNode;
import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * Resident sign-in by one-time code.
 *
 * <p>The property worth defending is that someone holding only a phone number learns nothing: a number
 * nobody uses must look exactly like one that is in use, and every way of getting the code wrong must
 * fail identically.
 */
class ResidentAuthTest extends PaymentIntegrationTestBase {

    private MvcResult requestCode(String mobile) throws Exception {
        return mvc.perform(post("/api/resident/auth/otp").with(freshIp())
                .contentType("application/json")
                .content(json.writeValueAsString(Map.of("mobile", mobile)))).andReturn();
    }

    private MvcResult verify(String challengeId, String code) throws Exception {
        return mvc.perform(post("/api/resident/auth/verify").with(freshIp())
                .contentType("application/json")
                .content(json.writeValueAsString(Map.of("challengeId", challengeId, "code", code)))).andReturn();
    }

    @Test
    @DisplayName("an unknown number is answered exactly like a known one")
    void unknownNumber_looksIdentical() throws Exception {
        enablePortal(t.residentId(), "9811100011");

        JsonNode known = body(requestCode("9811100011"));
        JsonNode unknown = body(requestCode("9700000001"));

        assertEquals(200, requestCode("9700000002").getResponse().getStatus());
        // Same fields, same shape. The only difference is the dev-only code, which exists solely because
        // nothing is really sent in tests.
        assertNotNull(known.get("challengeId").asText());
        assertNotNull(unknown.get("challengeId").asText());
        assertEquals(known.get("expiresInSeconds").asInt(), unknown.get("expiresInSeconds").asInt());
        assertEquals(known.get("resendAfterSeconds").asInt(), unknown.get("resendAfterSeconds").asInt());

        // A decoy challenge is really stored, so a later verify fails the same way rather than faster.
        int rows = jdbc.queryForObject(
                "SELECT COUNT(*) FROM resident_otp_codes WHERE mobile_normalized = '917000000001'",
                Integer.class);
        assertEquals(0, rows, "the normalised form is 10-digit prefixed with 91");
        assertEquals(1, (int) jdbc.queryForObject(
                "SELECT COUNT(*) FROM resident_otp_codes WHERE mobile_normalized = '919700000001' AND resident_id IS NULL",
                Integer.class), "an unknown number must still leave a decoy challenge");
    }

    @Test
    @DisplayName("a decoy challenge fails with the same message as a wrong code")
    void decoy_failsLikeAWrongCode() throws Exception {
        enablePortal(t.residentId(), "9811100022");
        JsonNode real = body(requestCode("9811100022"));
        JsonNode decoy = body(requestCode("9700000003"));

        MvcResult wrongCode = verify(real.get("challengeId").asText(), "000000");
        MvcResult decoyAttempt = verify(decoy.get("challengeId").asText(), "123456");

        assertEquals(wrongCode.getResponse().getStatus(), decoyAttempt.getResponse().getStatus());
        assertEquals(body(wrongCode).get("message").asText(), body(decoyAttempt).get("message").asText());
    }

    @Test
    @DisplayName("the right code signs the resident in, and only once")
    void correctCode_signsInAndIsSingleUse() throws Exception {
        enablePortal(t.residentId(), "9811100033");
        JsonNode challenge = body(requestCode("9811100033"));
        String id = challenge.get("challengeId").asText();
        String code = challenge.get("devCode").asText();

        JsonNode session = body(verify(id, code));
        assertNotNull(session.get("accessToken").asText());
        assertEquals("RESIDENT", session.get("resident").get("roles").get(0).asText());

        assertEquals(400, verify(id, code).getResponse().getStatus(), "a code must not work twice");
    }

    @Test
    @DisplayName("the code is never stored in readable form, in the challenge or the message log")
    void theCodeIsNeverStoredInTheClear() throws Exception {
        enablePortal(t.residentId(), "9811100044");
        String code = body(requestCode("9811100044")).get("devCode").asText();

        int inChallenges = jdbc.queryForObject(
                "SELECT COUNT(*) FROM resident_otp_codes WHERE code_hash LIKE ?", Integer.class, "%" + code + "%");
        assertEquals(0, inChallenges, "the stored hash must not contain the code");

        int inMessages = jdbc.queryForObject(
                "SELECT COUNT(*) FROM whatsapp_messages WHERE body LIKE ?", Integer.class, "%" + code + "%");
        assertEquals(0, inMessages, "the message log must keep a redacted body");
    }

    @Test
    @DisplayName("the sign-in code goes out even though the resident never opted in to WhatsApp marketing")
    void otpBypassesMarketingConsent() throws Exception {
        enablePortal(t.residentId(), "9811100055");
        whatsAppConsent(t.residentId(), false);

        requestCode("9811100055");

        String status = jdbc.queryForObject("""
                SELECT status FROM whatsapp_messages WHERE template_code = 'RESIDENT_OTP'
                 ORDER BY id DESC LIMIT 1""", String.class);
        assertNotEquals("SKIPPED_NO_CONSENT", status);
    }

    @Test
    @DisplayName("five wrong codes spend the challenge but do not lock the account")
    void repeatedWrongCodes_spendOnlyTheCode() throws Exception {
        enablePortal(t.residentId(), "9811100066");
        String id = body(requestCode("9811100066")).get("challengeId").asText();

        for (int i = 0; i < 5; i++) {
            assertEquals(400, verify(id, "000000").getResponse().getStatus());
        }
        Boolean locked = jdbc.queryForObject(
                "SELECT locked_until IS NOT NULL FROM resident_logins WHERE resident_id = ?",
                Boolean.class, t.residentId());
        assertFalse(locked, "anyone who knows the number could otherwise lock its owner out");
        Boolean spent = jdbc.queryForObject(
                "SELECT consumed_at IS NOT NULL FROM resident_otp_codes WHERE challenge_id = ?", Boolean.class, id);
        assertTrue(spent, "the guessed code must stop working");
    }

    @Test
    @DisplayName("a second code cannot be requested straight away")
    void resendIsThrottled() throws Exception {
        enablePortal(t.residentId(), "9811100077");
        assertEquals(200, requestCode("9811100077").getResponse().getStatus());
        assertEquals(429, requestCode("9811100077").getResponse().getStatus());
    }

    @Test
    @DisplayName("asking for a new code invalidates the previous one")
    void anOlderCodeStopsWorking() throws Exception {
        enablePortal(t.residentId(), "9811100088");
        JsonNode first = body(requestCode("9811100088"));
        // Step past the resend interval rather than waiting a real minute.
        jdbc.update("UPDATE resident_otp_codes SET created_at = created_at - INTERVAL 2 MINUTE");
        JsonNode second = body(requestCode("9811100088"));

        assertEquals(400, verify(first.get("challengeId").asText(), first.get("devCode").asText())
                .getResponse().getStatus(), "the superseded code must stop working");
        assertEquals(200, verify(second.get("challengeId").asText(), second.get("devCode").asText())
                .getResponse().getStatus());
    }

    @Test
    @DisplayName("a number with no portal access gets no code back, even in development")
    void devCodeIsNeverReturnedForAnUnknownNumber() throws Exception {
        JsonNode unknown = body(requestCode("9700000009"));
        assertTrue(unknown.get("devCode") == null || unknown.get("devCode").isNull());
    }

    @Test
    @DisplayName("access that has been switched off cannot sign in")
    void disabledAccess_cannotSignIn() throws Exception {
        enablePortal(t.residentId(), "9811100099");
        jdbc.update("UPDATE resident_logins SET access_enabled = FALSE WHERE resident_id = ?", t.residentId());

        JsonNode challenge = body(requestCode("9811100099"));
        assertTrue(challenge.get("devCode") == null || challenge.get("devCode").isNull(),
                "a disabled login is treated as an unknown number");
    }

}
