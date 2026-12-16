package com.hostelmanagement.resident;

import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

class ResidentAccessOnAdmissionTest extends PaymentIntegrationTestBase {

    @Test
    @DisplayName("admitting a resident gives them app access")
    void admissionGrantsAccess() throws Exception {
        long bedId = bed(room(t.hostelId(), floor(building(t.hostelId())), "801"), "A");
        var admitted = send(post("/api/admissions"), t.owner(), Map.of("residentId", t.residentId(), "bedId", bedId,
                "admissionDate", LocalDate.now().toString(), "monthlyRent", 6000, "securityDeposit", 0,
                "billingCycle", "MONTHLY", "sendWhatsApp", false));
        assertEquals(201, admitted.getResponse().getStatus(), admitted.getResponse().getContentAsString());

        var access = body(send(get("/api/residents/{id}/portal-access", t.residentId()), t.owner(), null));
        assertTrue(access.path("enabled").asBoolean(), access.toString());

        var invite = body(send(post("/api/residents/{id}/portal-access/invite", t.residentId()), t.owner(), null));
        assertTrue(invite.path("link").asText().endsWith("/resident/code"), invite.toString());
        assertTrue(invite.has("status"), invite.toString());
        assertEquals(403, send(post("/api/residents/{id}/portal-access/invite", t.residentId()), t.viewer(), null)
                .getResponse().getStatus());
    }
}
