package com.hostelmanagement.resident;

import com.fasterxml.jackson.databind.JsonNode;
import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;

import java.time.LocalDate;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * Leaving requests, and the thing that makes them worth having: an approved one turns into an upcoming
 * vacancy on the existing forecast without any new forecasting code.
 */
class VacateRequestTest extends PaymentIntegrationTestBase {

    private long admissionId;
    private long bedId;

    @BeforeEach
    void admitTheResident() {
        enablePortal(t.residentId(), "9822200011");
        bedId = bed(room(t.hostelId(), floor(building(t.hostelId())), "201"), "A");
        admissionId = admit(t.residentId(), t.hostelId(), bedId, null);
    }

    private MvcResult giveNotice(LocalDate when) throws Exception {
        return sendAsResident(post("/api/resident/vacate-requests"), t.residentId(),
                Map.of("requestedCheckoutDate", when.toString(), "reason", "Moving for work"));
    }

    @Test
    @DisplayName("an approved request becomes an upcoming vacancy on the forecast")
    void approval_feedsTheVacancyForecast() throws Exception {
        LocalDate leaving = LocalDate.now().plusDays(20);
        JsonNode created = body(giveNotice(leaving));
        long id = created.get("id").asLong();
        assertEquals("PENDING", created.get("status").asText());

        // Before approval the bed is not expected to free up.
        JsonNode before = body(send(get("/api/dashboard/vacancies?days=30"), t.owner(), null));
        assertFalse(mentionsBed(before), "an unapproved request must not move the forecast");

        MvcResult approved = send(post("/api/vacate-requests/{id}/approve", id), t.owner(),
                Map.of("checkoutDate", leaving.toString(), "notes", "Confirmed"));
        assertEquals(200, approved.getResponse().getStatus(), approved.getResponse().getContentAsString());

        // The admission now carries the date, which is the forecast's only input.
        assertEquals(leaving, jdbc.queryForObject(
                "SELECT expected_checkout_date FROM admissions WHERE id = ?", LocalDate.class, admissionId));
        assertTrue(jdbc.queryForObject(
                "SELECT checkout_confirmed FROM admissions WHERE id = ?", Boolean.class, admissionId));

        JsonNode after = body(send(get("/api/dashboard/vacancies?days=30"), t.owner(), null));
        assertTrue(mentionsBed(after), "the approved checkout should now appear in the forecast");
    }

    private boolean mentionsBed(JsonNode forecast) {
        for (JsonNode item : forecast.get("items")) {
            if (item.get("bedId").asLong() == bedId) {
                return true;
            }
        }
        return false;
    }

    @Test
    @DisplayName("rejecting a request leaves the stay completely alone")
    void rejection_doesNotTouchTheAdmission() throws Exception {
        // Staff had already set their own expected date; rejecting a request must not wipe it.
        LocalDate staffDate = LocalDate.now().plusDays(45);
        jdbc.update("UPDATE admissions SET expected_checkout_date = ? WHERE id = ?",
                java.sql.Date.valueOf(staffDate), admissionId);

        long id = body(giveNotice(LocalDate.now().plusDays(10))).get("id").asLong();
        assertEquals(200, send(post("/api/vacate-requests/{id}/reject", id), t.owner(),
                Map.of("notes", "Please stay to the end of the month")).getResponse().getStatus());

        assertEquals(staffDate, jdbc.queryForObject(
                "SELECT expected_checkout_date FROM admissions WHERE id = ?", LocalDate.class, admissionId));
        assertEquals("REJECTED", jdbc.queryForObject(
                "SELECT status FROM vacate_requests WHERE id = ?", String.class, id));
    }

    @Test
    @DisplayName("only one request can be open at a time")
    void onlyOneOpenRequestPerStay() throws Exception {
        assertEquals(201, giveNotice(LocalDate.now().plusDays(20)).getResponse().getStatus());
        MvcResult second = giveNotice(LocalDate.now().plusDays(25));
        assertEquals(409, second.getResponse().getStatus(),
                "a second open request must be refused by the unique index");
    }

    @Test
    @DisplayName("a withdrawn request frees the resident to give notice again")
    void withdrawingReopensTheOption() throws Exception {
        long id = body(giveNotice(LocalDate.now().plusDays(20))).get("id").asLong();
        assertEquals(200, sendAsResident(post("/api/resident/vacate-requests/{id}/withdraw", id),
                t.residentId(), null).getResponse().getStatus());
        assertEquals(201, giveNotice(LocalDate.now().plusDays(28)).getResponse().getStatus());
    }

    @Test
    @DisplayName("short notice is flagged for the reviewer, never refused")
    void shortNoticeIsFlaggedNotBlocked() throws Exception {
        jdbc.update("UPDATE owner_settings SET notice_period_days = 30 WHERE owner_id = ?", t.ownerId());

        JsonNode created = body(giveNotice(LocalDate.now().plusDays(5)));
        assertTrue(created.get("shortNotice").asBoolean(), "five days against a thirty-day policy is short");
        assertEquals(5, created.get("noticeDaysGiven").asInt());
        assertEquals(30, created.get("noticePeriodDays").asInt());
        assertEquals("PENDING", created.get("status").asText(), "it is still accepted");
    }

    @Test
    @DisplayName("a date in the past is refused")
    void pastDatesAreRefused() throws Exception {
        assertEquals(400, giveNotice(LocalDate.now().minusDays(1)).getResponse().getStatus());
        assertEquals(400, giveNotice(LocalDate.now()).getResponse().getStatus());
    }

    @Test
    @DisplayName("checking the resident out closes the request instead of leaving it open for ever")
    void checkoutClosesTheRequest() throws Exception {
        long id = body(giveNotice(LocalDate.now().plusDays(20))).get("id").asLong();
        assertEquals(200, send(post("/api/vacate-requests/{id}/approve", id), t.owner(),
                Map.of("checkoutDate", LocalDate.now().plusDays(20).toString())).getResponse().getStatus());

        MvcResult checkout = send(post("/api/admissions/{id}/checkout", admissionId), t.owner(),
                Map.of("checkoutDate", LocalDate.now().toString(), "notes", "Left today"));
        assertEquals(200, checkout.getResponse().getStatus(), checkout.getResponse().getContentAsString());

        assertEquals("COMPLETED", jdbc.queryForObject(
                "SELECT status FROM vacate_requests WHERE id = ?", String.class, id));
    }

    @Test
    @DisplayName("checking out also starts the clock on read-only app access")
    void checkoutSetsTheGracePeriod() throws Exception {
        send(post("/api/admissions/{id}/checkout", admissionId), t.owner(),
                Map.of("checkoutDate", LocalDate.now().toString()));

        LocalDate expires = jdbc.queryForObject(
                "SELECT access_expires_on FROM resident_logins WHERE resident_id = ?",
                LocalDate.class, t.residentId());
        assertEquals(LocalDate.now().plusDays(90), expires,
                "the default grace period keeps receipts reachable for ninety days");
    }

    @Test
    @DisplayName("staff only see leaving requests for hostels they are assigned to")
    void requestsAreScopedToAssignedHostels() throws Exception {
        giveNotice(LocalDate.now().plusDays(20));

        // A manager of the other hostel only.
        var otherManager = makeUser(t, "MANAGER",
                java.util.Set.of("HOSTEL_VIEW", "RESIDENT_VIEW", "RESIDENT_MANAGE"), t.hostel2Id());
        JsonNode theirs = body(send(get("/api/vacate-requests"), otherManager, null));
        assertEquals(0, theirs.size(), "a manager of another hostel should see nothing");

        JsonNode ours = body(send(get("/api/vacate-requests"), t.owner(), null));
        assertEquals(1, ours.size());
        assertNull(ours.get(0).get("reviewerName").textValue());
    }
}
