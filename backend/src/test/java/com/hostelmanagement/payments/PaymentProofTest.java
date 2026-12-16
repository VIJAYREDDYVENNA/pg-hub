package com.hostelmanagement.payments;

import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MvcResult;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** A screenshot changes nothing until staff approve it. */
class PaymentProofTest extends PaymentIntegrationTestBase {

    private long invoiceId;

    @BeforeEach
    void bill() {
        admit(t.residentId(), t.hostelId(), bed(room(t.hostelId(), floor(building(t.hostelId())), "701"), "A"), null);
        admit(t.resident2Id(), t.hostelId(), bed(room(t.hostelId(), floor(building(t.hostelId())), "702"), "A"), null);
        enablePortal(t.residentId(), "9844400055");
        enablePortal(t.resident2Id(), "9844400056");
        invoiceId = invoice("4000");
    }

    private MvcResult submit(long residentId, String amount) throws Exception {
        byte[] png = {(byte) 0x89, 'P', 'N', 'G', 13, 10, 26, 10, 0, 0, 0, 0};
        return mvc.perform(multipart("/api/resident/invoices/{id}/proofs", invoiceId)
                        .file(new MockMultipartFile("file", "upi.png", "image/png", png))
                        .param("amount", amount).param("method", "UPI").param("reference", "UTR123")
                        .with(asResident(residentId)))
                .andReturn();
    }

    @Test
    @DisplayName("the bill is paid only after approval, once")
    void approveRecordsOnePayment() throws Exception {
        MvcResult sent = submit(t.residentId(), "4000");
        assertEquals(201, sent.getResponse().getStatus(), sent.getResponse().getContentAsString());
        long id = body(sent).path("id").asLong();
        assertMoney("0", amountPaid(invoiceId));
        assertEquals(409, submit(t.residentId(), "4000").getResponse().getStatus());
        assertEquals(200, send(get("/api/payment-proofs/{id}/file", id), t.owner(), null).getResponse().getStatus());

        jdbc.update("UPDATE residents SET whatsapp_opt_in = TRUE WHERE id = ?", t.residentId());
        MvcResult approved = send(post("/api/payment-proofs/{id}/approve", id), t.owner(), null);
        assertEquals(200, approved.getResponse().getStatus(), approved.getResponse().getContentAsString());
        assertEquals("PAID", invoiceStatus(invoiceId));
        assertEquals(409, send(post("/api/payment-proofs/{id}/approve", id), t.owner(), null).getResponse().getStatus());
        assertEquals(1, paymentCount(t.residentId()));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM whatsapp_messages WHERE resident_id = ?",
                Integer.class, t.residentId()), "the resident is thanked on WhatsApp");
    }

    @Test
    @DisplayName("rejecting needs a reason and records no money")
    void reject() throws Exception {
        long id = body(submit(t.residentId(), "1000")).path("id").asLong();
        assertEquals(400, send(post("/api/payment-proofs/{id}/reject", id), t.owner(), Map.of("note", ""))
                .getResponse().getStatus());
        assertEquals(200, send(post("/api/payment-proofs/{id}/reject", id), t.owner(), Map.of("note", "Not received"))
                .getResponse().getStatus());
        assertEquals(0, paymentCount(t.residentId()));
        assertEquals(201, submit(t.residentId(), "1000").getResponse().getStatus(), "may send another one");
    }

    @Test
    @DisplayName("only the right people: not another resident, not a viewer, not another owner")
    void access() throws Exception {
        assertEquals(404, submit(t.resident2Id(), "100").getResponse().getStatus());
        assertEquals(400, submit(t.residentId(), "4001").getResponse().getStatus());
        long id = body(submit(t.residentId(), "100")).path("id").asLong();
        assertEquals(403, send(post("/api/payment-proofs/{id}/approve", id), t.viewer(), null).getResponse().getStatus());
        assertEquals(404, send(post("/api/payment-proofs/{id}/approve", id), newTenant().owner(), null)
                .getResponse().getStatus());
    }
}
