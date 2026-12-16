package com.hostelmanagement.resident;

import com.fasterxml.jackson.databind.JsonNode;
import com.hostelmanagement.notification.RentReminderService;
import com.hostelmanagement.notification.push.MockPushProvider;
import com.hostelmanagement.notification.push.PushProvider;
import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MvcResult;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** The resident's inbox and push messages, delivered by the mock provider. */
class ResidentNotificationTest extends PaymentIntegrationTestBase {

    @Autowired PushProvider push;
    @Autowired RentReminderService reminders;

    private String token;

    @BeforeEach
    void stay() throws Exception {
        long bed = bed(room(t.hostelId(), floor(building(t.hostelId())), "301"), "A");
        admit(t.residentId(), t.hostelId(), bed, null);
        enablePortal(t.residentId(), "9833300077");
        token = "ExponentPushToken[" + UUID.randomUUID() + "]";
        MvcResult r = sendAsResident(post("/api/resident/devices"), t.residentId(),
                Map.of("token", token, "platform", "ANDROID"));
        assertEquals(204, r.getResponse().getStatus());
    }

    private MockPushProvider mock() {
        return (MockPushProvider) push;
    }

    private List<PushProvider.PushMessage> pushed() {
        return mock().sent().stream().filter(m -> m.tokens().contains(token)).toList();
    }

    private JsonNode inbox(long residentId) throws Exception {
        return json.readTree(sendAsResident(get("/api/resident/notifications"), residentId, null)
                .getResponse().getContentAsString()).path("content");
    }

    private void announce(String body) throws Exception {
        MvcResult r = send(post("/api/announcements"), t.owner(),
                Map.of("hostelId", t.hostelId(), "title", "Water", "body", body, "sendWhatsApp", false));
        assertEquals(201, r.getResponse().getStatus(), r.getResponse().getContentAsString());
    }

    @Test
    @DisplayName("an announcement reaches the inbox and the phone, without phone numbers on the lock screen")
    void announcement() throws Exception {
        announce("Tank cleaning on 12-12-2026. Call 98765 43210.");

        JsonNode items = inbox(t.residentId());
        assertEquals(1, items.size());
        assertTrue(items.get(0).path("body").asText().contains("98765 43210"), "the inbox keeps the full text");
        assertEquals(1, pushed().size());
        assertEquals("Tank cleaning on 12-12-2026. Call [number].", pushed().get(0).body());
        assertEquals(0, inbox(t.resident2Id()).size(), "another hostel's resident gets nothing");
    }

    @Test
    @DisplayName("read state belongs to the resident")
    void readState() throws Exception {
        announce("Hello");
        long id = inbox(t.residentId()).get(0).path("id").asLong();

        assertEquals(404, sendAsResident(post("/api/resident/notifications/{id}/read", id), t.resident2Id(), null)
                .getResponse().getStatus());
        assertEquals(1, body(sendAsResident(get("/api/resident/notifications/unread-count"), t.residentId(), null))
                .path("count").asInt());
        sendAsResident(post("/api/resident/notifications/read-all"), t.residentId(), null);
        assertEquals(0, body(sendAsResident(get("/api/resident/notifications/unread-count"), t.residentId(), null))
                .path("count").asInt());
    }

    @Test
    @DisplayName("automatic reminders reach a resident who refused WhatsApp, once per stage")
    void reminderWithoutWhatsAppConsent() throws Exception {
        autoReminders(t.ownerId(), true, 5);
        whatsAppConsent(t.residentId(), false);
        invoice(t, t.hostelId(), t.residentId(), "4000", LocalDate.now().plusDays(3));

        reminders.run(LocalDate.now());
        reminders.run(LocalDate.now());

        assertEquals(1, inbox(t.residentId()).size());
        assertEquals("RENT_REMINDER", inbox(t.residentId()).get(0).path("type").asText());
        assertEquals(1, pushed().size());
    }

    @Test
    @DisplayName("a signed-out phone and a rejected token get nothing more")
    void removedAndRejectedDevices() throws Exception {
        mock().reject(token);
        announce("First");
        assertEquals(0, (int) jdbc.queryForObject("SELECT COUNT(*) FROM push_devices WHERE token = ?",
                Integer.class, token));

        sendAsResident(post("/api/resident/devices"), t.residentId(), Map.of("token", token, "platform", "IOS"));
        sendAsResident(delete("/api/resident/devices"), t.residentId(), Map.of("token", token));
        int before = pushed().size();
        announce("Second");
        assertEquals(before, pushed().size());
        assertEquals(2, inbox(t.residentId()).size());
    }

    @Test
    @DisplayName("approving a leaving request tells the resident")
    void vacateApproved() throws Exception {
        long id = body(sendAsResident(post("/api/resident/vacate-requests"), t.residentId(),
                Map.of("requestedCheckoutDate", LocalDate.now().plusDays(30).toString()))).path("id").asLong();
        assertEquals(200, send(post("/api/vacate-requests/{id}/approve", id), t.owner(), Map.of())
                .getResponse().getStatus());

        assertEquals("VACATE_APPROVED", inbox(t.residentId()).get(0).path("type").asText());
    }
}
