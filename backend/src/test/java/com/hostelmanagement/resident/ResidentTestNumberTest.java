package com.hostelmanagement.resident;

import com.fasterxml.jackson.databind.JsonNode;
import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** A made-up number is sent nothing and reads its code off the screen; a real one is sent it. */
@TestPropertySource(properties = "app.resident-portal.test-codes=true")
class ResidentTestNumberTest extends PaymentIntegrationTestBase {

    private int codesSent() {
        return jdbc.queryForObject("SELECT COUNT(*) FROM whatsapp_messages WHERE template_code = 'RESIDENT_OTP'",
                Integer.class);
    }

    private JsonNode askFor(String mobile) throws Exception {
        jdbc.update("DELETE FROM resident_otp_codes WHERE mobile_normalized = ?", "91" + mobile);
        return body(mvc.perform(post("/api/resident/auth/otp").with(freshIp())
                .contentType("application/json")
                .content(json.writeValueAsString(Map.of("mobile", mobile)))).andReturn());
    }

    @Test
    @DisplayName("a number that cannot be real gets its code on screen and nothing is sent")
    void testNumber_showsTheCodeAndSendsNothing() throws Exception {
        enablePortal(t.residentId(), "1000000901");
        int before = codesSent();

        JsonNode challenge = askFor("1000000901");

        assertEquals(before, codesSent(), "nothing may be sent to a made-up number");
        var signIn = mvc.perform(post("/api/resident/auth/verify").with(freshIp())
                .contentType("application/json")
                .content(json.writeValueAsString(Map.of("challengeId", challenge.get("challengeId").asText(),
                        "code", challenge.get("devCode").asText())))).andReturn();
        assertEquals(200, signIn.getResponse().getStatus());
    }

    @Test
    @DisplayName("a real-looking number is sent its code")
    void realNumber_isSentTheCode() throws Exception {
        enablePortal(t.residentId(), "9811100902");
        int before = codesSent();

        askFor("9811100902");

        assertTrue(codesSent() > before);
    }
}
