package com.hostelmanagement.payments;

import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** The page the mobile checkout returns to hands fields back and lets nothing else through. */
class AppPaymentReturnTest extends PaymentIntegrationTestBase {

    @Test
    @DisplayName("needs no sign-in, returns only known fields and cannot be used to inject script")
    void handsBackCleanFields() throws Exception {
        var response = mvc.perform(post("/api/public/app-return/razorpay")
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .header("Origin", "null")
                .param("razorpay_payment_id", "pay_123")
                .param("razorpay_signature", "</script><script>alert(1)</script>")
                .param("other", "ignored"))
                .andReturn().getResponse();

        assertEquals(200, response.getStatus());
        String html = response.getContentAsString();
        assertTrue(html.contains("\"razorpay_payment_id\":\"pay_123\""));
        assertFalse(html.contains("</script><script>"));
        assertFalse(html.contains("ignored"));
    }
}
