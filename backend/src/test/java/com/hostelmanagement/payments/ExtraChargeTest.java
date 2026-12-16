package com.hostelmanagement.payments;

import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

class ExtraChargeTest extends PaymentIntegrationTestBase {

    @Autowired
    private InvoiceService invoiceService;
    @Autowired
    private com.hostelmanagement.admission.AdmissionRepository admissionRepository;

    private void admitViaApi(long residentId, String room) throws Exception {
        long bedId = bed(room(t.hostelId(), floor(building(t.hostelId())), room), "A");
        var r = send(post("/api/admissions"), t.owner(), Map.of("residentId", residentId, "bedId", bedId,
                "admissionDate", LocalDate.now().toString(), "monthlyRent", 6000, "securityDeposit", 0,
                "billingCycle", "MONTHLY", "sendWhatsApp", false));
        assertEquals(201, r.getResponse().getStatus(), r.getResponse().getContentAsString());
    }

    private BigDecimal billed(long residentId) {
        return jdbc.queryForObject("SELECT COALESCE(SUM(total_amount), 0) FROM invoices "
                + "WHERE resident_id = ? AND status <> 'CANCELLED'", BigDecimal.class, residentId);
    }

    @Test
    @DisplayName("every tenant pays the charge, later months get it too, and removing it restores unpaid bills")
    void addRepeatAndRemove() throws Exception {
        admitViaApi(t.residentId(), "901");
        admitViaApi(t.resident2Id(), "902");

        var made = send(post("/api/extra-charges"), t.owner(), Map.of("title", "Electricity", "amount", 300,
                "hostelIds", List.of(t.hostelId()), "frequency", "MONTHLY"));
        assertEquals(201, made.getResponse().getStatus(), made.getResponse().getContentAsString());
        assertEquals(2, body(made).path("tenantsBilled").asInt(), body(made).toString());
        assertEquals(0, new BigDecimal("6300").compareTo(billed(t.residentId())));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM invoice_items it JOIN invoices i ON i.id = it.invoice_id "
                + "WHERE i.resident_id = ? AND it.description = 'Electricity'", Integer.class, t.residentId()));

        // Next month's rent bill carries it, once
        var admission = admissionRepository.findFirstByResidentIdAndStatus(t.residentId(), "ACTIVE").orElseThrow();
        for (int i = 0; i < 2; i++) {
            invoiceService.generateRentInvoices(admission, ownerOf(),
                    LocalDate.now().plusMonths(1), null);
        }
        assertEquals(0, new BigDecimal("12600").compareTo(billed(t.residentId())));

        long id = body(made).path("id").asLong();
        assertEquals(403, send(delete("/api/extra-charges/{id}", id), t.viewer(), null).getResponse().getStatus());
        assertEquals(200, send(delete("/api/extra-charges/{id}", id), t.owner(), null).getResponse().getStatus());
        assertEquals(0, new BigDecimal("12000").compareTo(billed(t.residentId())));
        assertEquals("REMOVED", body(send(get("/api/extra-charges"), t.owner(), null)).get(0).path("status").asText());
    }

    private Long ownerOf() {
        return jdbc.queryForObject("SELECT owner_id FROM residents WHERE id = ?", Long.class, t.residentId());
    }
}
