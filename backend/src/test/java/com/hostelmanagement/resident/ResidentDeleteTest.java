package com.hostelmanagement.resident;

import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

class ResidentDeleteTest extends PaymentIntegrationTestBase {

    private int remove() throws Exception {
        return send(delete("/api/residents/{id}", t.residentId()), t.owner(), null).getResponse().getStatus();
    }

    @Test
    @DisplayName("only a vacated resident can be deleted, and is then gone from the list")
    void deleteAfterVacating() throws Exception {
        long bedId = bed(room(t.hostelId(), floor(building(t.hostelId())), "802"), "A");
        var admitted = send(post("/api/admissions"), t.owner(), Map.of("residentId", t.residentId(), "bedId", bedId,
                "admissionDate", LocalDate.now().toString(), "monthlyRent", 6000, "securityDeposit", 0,
                "billingCycle", "MONTHLY", "sendWhatsApp", false));
        assertEquals(201, admitted.getResponse().getStatus(), admitted.getResponse().getContentAsString());
        assertEquals(409, remove(), "still staying");

        // Checkout itself is covered elsewhere; here only the resulting state matters.
        jdbc.update("UPDATE residents SET status = 'CHECKED_OUT' WHERE id = ?", t.residentId());
        jdbc.update("UPDATE invoices SET status = 'CANCELLED' WHERE resident_id = ?", t.residentId());
        assertEquals(403, send(delete("/api/residents/{id}", t.residentId()), t.viewer(), null).getResponse().getStatus());
        assertEquals(204, remove());

        assertEquals(404, send(get("/api/residents/{id}", t.residentId()), t.owner(), null).getResponse().getStatus());
        var list = body(send(get("/api/residents"), t.owner(), null));
        list.path("content").forEach(r -> org.junit.jupiter.api.Assertions.assertNotEquals(t.residentId(), r.path("id").asLong()));
    }
}
