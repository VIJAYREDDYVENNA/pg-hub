package com.hostelmanagement.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * One sign-in for every kind of account.
 *
 * <p>What matters is that choosing between them cannot be used to learn anything: a wrong staff
 * password and an unknown mobile number have to come back identically, because the same form now
 * accepts both.
 */
class SignInTest extends PaymentIntegrationTestBase {

    private MvcResult signIn(String identifier, String password) throws Exception {
        return mvc.perform(post("/api/auth/sign-in").with(freshIp())
                .contentType("application/json")
                .content(json.writeValueAsString(Map.of("identifier", identifier, "password", password))))
                .andReturn();
    }

    /** A resident with portal access, an active stay and a password they chose. */
    private String residentWithPassword(String mobile, String password) throws Exception {
        long bed = bed(room(t.hostelId(), floor(building(t.hostelId())), "501"), "A");
        admit(t.residentId(), t.hostelId(), bed, null);
        enablePortal(t.residentId(), mobile);
        assertEquals(200, sendAsResident(put("/api/resident/password"), t.residentId(),
                Map.of("newPassword", password)).getResponse().getStatus());
        return mobile;
    }

    @Test
    @DisplayName("a resident signs in with their mobile number and lands in the resident app")
    void residentSignsInWithMobile() throws Exception {
        String mobile = residentWithPassword("9866600011", "Hostel@2026");

        MvcResult result = signIn(mobile, "Hostel@2026");
        assertEquals(200, result.getResponse().getStatus(), result.getResponse().getContentAsString());

        JsonNode body = body(result);
        assertEquals("resident", body.get("portal").asText());
        assertNotNull(body.get("accessToken").asText());
        assertEquals("RESIDENT", body.get("resident").get("roles").get(0).asText());
        assertTrue(body.get("user").isNull(), "a resident session carries no staff user");

        String cookie = result.getResponse().getHeader("Set-Cookie");
        assertTrue(cookie.contains("hms_resident_refresh"), cookie);
        assertTrue(cookie.contains("/api/resident/auth"), "scoped to the resident sign-in path");
    }

    @Test
    @DisplayName("the same form signs staff in and says where they belong")
    void staffSignInThroughTheSameForm() throws Exception {
        // The seeded demo owner is not present in the test schema, so use a real user with a password.
        String email = "shared-signin-" + System.nanoTime() + "@test.dev";
        long userId = user(t.ownerId(), "shared-signin");
        jdbc.update("UPDATE users SET email = ?, password_hash = ? WHERE id = ?",
                email, new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder(4)
                        .encode("Owner@12345"), userId);
        jdbc.update("INSERT INTO user_roles (user_id, role_id) SELECT ?, id FROM roles WHERE code = 'OWNER'",
                userId);

        MvcResult result = signIn(email, "Owner@12345");
        assertEquals(200, result.getResponse().getStatus(), result.getResponse().getContentAsString());

        JsonNode body = body(result);
        assertEquals("staff", body.get("portal").asText());
        assertEquals(email, body.get("user").get("email").asText());
        assertTrue(body.get("resident").isNull());
        assertTrue(result.getResponse().getHeader("Set-Cookie").contains("hms_refresh"));
    }

    @Test
    @DisplayName("a wrong staff password and an unknown mobile fail identically")
    void failuresAreIndistinguishable() throws Exception {
        residentWithPassword("9866600022", "Hostel@2026");

        MvcResult wrongResidentPassword = signIn("9866600022", "NotTheOne1");
        MvcResult unknownMobile = signIn("9700000111", "NotTheOne1");
        MvcResult unknownEmail = signIn("nobody-" + System.nanoTime() + "@test.dev", "NotTheOne1");

        assertEquals(401, wrongResidentPassword.getResponse().getStatus());
        assertEquals(401, unknownMobile.getResponse().getStatus());
        assertEquals(401, unknownEmail.getResponse().getStatus());

        String a = body(wrongResidentPassword).get("message").asText();
        String b = body(unknownMobile).get("message").asText();
        String c = body(unknownEmail).get("message").asText();
        assertEquals(a, b, "an unknown number must read the same as a wrong password");
        assertEquals(a, c, "and the same as an unknown e-mail address");
        // The wording must not give away which kind of identifier was recognised.
        assertTrue(a.toLowerCase().contains("sign-in details"), a);
    }

    @Test
    @DisplayName("a resident who has set no password cannot be signed in by password")
    void residentWithoutAPasswordCannotUseOne() throws Exception {
        long bed = bed(room(t.hostelId(), floor(building(t.hostelId())), "502"), "A");
        admit(t.residentId(), t.hostelId(), bed, null);
        enablePortal(t.residentId(), "9866600033");

        assertEquals(401, signIn("9866600033", "Anything@1").getResponse().getStatus(),
                "they sign in with a one-time code until they choose a password");
    }

    @Test
    @DisplayName("withdrawing app access stops the password working too")
    void withdrawnAccessBlocksPasswordSignIn() throws Exception {
        String mobile = residentWithPassword("9866600044", "Hostel@2026");
        assertEquals(200, signIn(mobile, "Hostel@2026").getResponse().getStatus());

        jdbc.update("UPDATE resident_logins SET access_enabled = FALSE WHERE resident_id = ?", t.residentId());
        assertEquals(401, signIn(mobile, "Hostel@2026").getResponse().getStatus());
    }

    @Test
    @DisplayName("changing a password needs the current one")
    void changingAPasswordNeedsTheCurrentOne() throws Exception {
        residentWithPassword("9866600055", "Hostel@2026");

        assertEquals(400, sendAsResident(put("/api/resident/password"), t.residentId(),
                Map.of("newPassword", "Something@9")).getResponse().getStatus(),
                "once one is set, the current password is required");

        assertEquals(200, sendAsResident(put("/api/resident/password"), t.residentId(),
                Map.of("currentPassword", "Hostel@2026", "newPassword", "Something@9"))
                .getResponse().getStatus());
        assertEquals(200, signIn("9866600055", "Something@9").getResponse().getStatus());
    }

    @Test
    @DisplayName("a weak password is refused")
    void weakPasswordsAreRefused() throws Exception {
        long bed = bed(room(t.hostelId(), floor(building(t.hostelId())), "503"), "A");
        admit(t.residentId(), t.hostelId(), bed, null);
        enablePortal(t.residentId(), "9866600066");

        assertEquals(400, sendAsResident(put("/api/resident/password"), t.residentId(),
                Map.of("newPassword", "short")).getResponse().getStatus());
        assertEquals(400, sendAsResident(put("/api/resident/password"), t.residentId(),
                Map.of("newPassword", "alllettersonly")).getResponse().getStatus());
    }

    @Test
    @DisplayName("the password is never stored in readable form")
    void passwordIsHashed() throws Exception {
        residentWithPassword("9866600077", "Hostel@2026");
        String stored = jdbc.queryForObject(
                "SELECT password_hash FROM resident_logins WHERE resident_id = ?", String.class, t.residentId());
        assertNotNull(stored);
        assertTrue(stored.startsWith("$2"), "expected a bcrypt hash but found " + stored);
        assertEquals(0, (int) jdbc.queryForObject(
                "SELECT COUNT(*) FROM resident_logins WHERE password_hash = 'Hostel@2026'", Integer.class),
                "the plaintext must not be anywhere in the table");
    }
}
