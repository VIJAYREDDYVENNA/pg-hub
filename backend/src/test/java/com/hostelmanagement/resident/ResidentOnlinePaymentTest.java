package com.hostelmanagement.resident;

import com.fasterxml.jackson.databind.JsonNode;
import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** A resident paying their own invoice: no staff user is involved anywhere. */
class ResidentOnlinePaymentTest extends PaymentIntegrationTestBase {

    private long residentWithAccess() {
        enablePortal(t.residentId(), "9876500044");
        long b = bed(room(t.hostelId(), floor(building(t.hostelId())), "101"), "A");
        admit(t.residentId(), t.hostelId(), b, null);
        return t.residentId();
    }

    @Test
    @DisplayName("a successful resident payment is recorded, receipted, confirmed on WhatsApp and announced to staff")
    void residentPaymentIsRecorded() throws Exception {
        long resident = residentWithAccess();
        jdbc.update("UPDATE residents SET whatsapp_opt_in = TRUE WHERE id = ?", resident);
        long invoice = invoice("4000");
        // Notifications go to users with a role; the shared fixtures create none
        jdbc.update("INSERT INTO user_roles (user_id, role_id) SELECT ?, id FROM roles WHERE code = 'OWNER'", t.owner().userId());

        JsonNode order = body(sendAsResident(post("/api/resident/invoices/" + invoice + "/orders"), resident,
                Map.of("amount", "4000")));
        MvcResult confirmed = sendAsResident(post("/api/resident/payments/confirm"), resident, Map.of(
                "providerOrderId", order.get("checkout").get("orderId").asText(),
                "fields", Map.of("mock_payment_id", "pay_resident_1", "mock_outcome", "SUCCESS")));

        assertEquals(200, confirmed.getResponse().getStatus(), confirmed.getResponse().getContentAsString());
        assertEquals("SUCCEEDED", body(confirmed).get("status").asText());
        Map<String, Object> payment = jdbc.queryForMap("SELECT * FROM payments WHERE resident_id = ?", resident);
        assertEquals(null, payment.get("recorded_by"));
        assertEquals("RESIDENT", payment.get("source"));
        assertEquals("PAID", jdbc.queryForObject("SELECT status FROM invoices WHERE id = ?", String.class, invoice));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM whatsapp_messages WHERE resident_id = ? "
                + "AND template_code = 'PAYMENT_CONFIRMATION'", Integer.class, resident));
        assertEquals(true, jdbc.queryForObject("SELECT COUNT(*) FROM notifications WHERE owner_id = ? "
                + "AND type = 'PAYMENT_RECEIVED'", Integer.class, t.ownerId()) > 0);

        // Visible to the resident and to staff, with a receipt
        assertEquals(1, body(sendAsResident(get("/api/resident/payments"), resident, null)).size());
        assertEquals("Resident (online)", body(send(get("/api/payments/" + payment.get("id")), t.owner(), null))
                .get("recordedByName").asText());
        assertEquals(200, sendAsResident(get("/api/resident/payments/" + payment.get("id") + "/receipt.pdf"),
                resident, null).getResponse().getStatus());
    }
}
