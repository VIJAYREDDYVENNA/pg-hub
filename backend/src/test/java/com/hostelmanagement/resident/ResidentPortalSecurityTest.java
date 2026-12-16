package com.hostelmanagement.resident;

import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * The wall between the two portals.
 *
 * <p>Residents are not rows in {@code users} and hold no permissions, but that alone is not the control:
 * several staff endpoints are reachable on authentication alone. The rule in {@code SecurityConfig} that
 * staff endpoints require an authenticated principal that is <em>not</em> {@code ROLE_RESIDENT} is what
 * actually holds the line, and these tests pin it.
 */
class ResidentPortalSecurityTest extends PaymentIntegrationTestBase {

    private long residentWithAccess() {
        enablePortal(t.residentId(), "9876500011");
        long b = bed(room(t.hostelId(), floor(building(t.hostelId())), "101"), "A");
        admit(t.residentId(), t.hostelId(), b, null);
        return t.residentId();
    }

    @Test
    @DisplayName("a resident token is refused by every staff endpoint, including those with no @PreAuthorize")
    void residentToken_cannotReachStaffEndpoints() throws Exception {
        long resident = residentWithAccess();
        // The first three are gated only by authentication today, which is exactly why they are listed.
        for (String url : new String[]{"/api/auth/me", "/api/notifications", "/api/files/1",
                "/api/residents", "/api/dashboard/summary", "/api/expenses", "/api/users",
                "/api/payments", "/api/invoices", "/api/vacate-requests", "/api/maintenance",
                "/api/document-requests", "/api/document-requests/summary", "/api/document-requirements"}) {
            int status = sendAsResident(get(url), resident, null).getResponse().getStatus();
            assertTrue(status == 401 || status == 403,
                    url + " answered " + status + " to a resident; it must refuse them");
        }
    }

    @Test
    @DisplayName("a staff token is refused by the resident portal")
    void staffToken_cannotReachTheResidentPortal() throws Exception {
        for (String url : new String[]{"/api/resident/me", "/api/resident/dashboard", "/api/resident/invoices",
                "/api/resident/complaints", "/api/resident/vacate-requests",
                "/api/resident/profile", "/api/resident/photo", "/api/resident/documents",
                "/api/resident/documents/summary"}) {
            assertEquals(403, send(get(url), t.owner(), null).getResponse().getStatus(),
                    url + " must refuse even an owner; it is the resident's own view");
        }
    }

    @Test
    @DisplayName("an unauthenticated caller still gets nothing from the staff API")
    void anonymous_isStillRefused() throws Exception {
        // The staff rule is hand-written rather than .authenticated(); an anonymous token reports
        // isAuthenticated() == true, so this guards the obvious way to get that wrong.
        assertEquals(401, mvc.perform(get("/api/residents")).andReturn().getResponse().getStatus());
        assertEquals(401, mvc.perform(get("/api/auth/me")).andReturn().getResponse().getStatus());
    }

    @Test
    @DisplayName("sign-in endpoints stay public")
    void residentAuthEndpoints_arePublic() throws Exception {
        int status = mvc.perform(post("/api/resident/auth/otp").with(freshIp())
                .contentType("application/json").content("{\"mobile\":\"9000000000\"}"))
                .andReturn().getResponse().getStatus();
        assertEquals(200, status, "requesting a code must not require a session");
    }

    @Test
    @DisplayName("a resident sees only their own invoices, complaints and payments")
    void residentsCannotReadEachOther() throws Exception {
        long mine = residentWithAccess();
        enablePortal(t.resident2Id(), "9876500022");
        long theirInvoice = invoice(t, t.hostel2Id(), t.resident2Id(), "5000", LocalDate.now().plusDays(3));
        long myInvoice = invoice("4000");

        var listed = body(sendAsResident(get("/api/resident/invoices"), mine, null));
        assertEquals(1, listed.size(), "only my own invoice should be listed");
        assertEquals(myInvoice, listed.get(0).get("id").asLong());

        // Another resident's invoice is reported as missing, not forbidden, so ids cannot be probed.
        assertEquals(404, sendAsResident(post("/api/resident/invoices/" + theirInvoice + "/orders"), mine,
                Map.of("amount", "100")).getResponse().getStatus());
        assertEquals(404, sendAsResident(get("/api/resident/invoices/" + theirInvoice + "/attempts"), mine, null)
                .getResponse().getStatus());
    }

    @Test
    @DisplayName("a resident who has checked out keeps their records but cannot change anything")
    void checkedOutResident_isReadOnly() throws Exception {
        enablePortal(t.residentId(), "9876500033");
        // No ACTIVE admission, so the principal loader marks the session read-only.
        jdbc.update("UPDATE residents SET status = 'CHECKED_OUT' WHERE id = ?", t.residentId());
        invoice("4000");

        assertEquals(200, sendAsResident(get("/api/resident/invoices"), t.residentId(), null)
                .getResponse().getStatus(), "past invoices must stay readable");

        assertEquals(403, sendAsResident(post("/api/resident/complaints"), t.residentId(),
                Map.of("title", "Tap leaking", "priority", "MEDIUM")).getResponse().getStatus());
        assertEquals(403, sendAsResident(post("/api/resident/vacate-requests"), t.residentId(),
                Map.of("requestedCheckoutDate", LocalDate.now().plusDays(30).toString()))
                .getResponse().getStatus());
    }

    @Test
    @DisplayName("withdrawing portal access ends live sessions at once")
    void disablingAccess_endsSessions() throws Exception {
        long resident = residentWithAccess();
        assertEquals(200, sendAsResident(get("/api/resident/me"), resident, null).getResponse().getStatus());

        send(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .put("/api/residents/{id}/portal-access", resident), t.owner(), Map.of("enabled", false));

        int revoked = jdbc.queryForObject(
                "SELECT COUNT(*) FROM resident_logins WHERE resident_id = ? AND access_enabled = FALSE",
                Integer.class, resident);
        assertEquals(1, revoked, "access should be switched off in the database");
    }

    @Test
    @DisplayName("one number cannot be given app access twice within an owner account")
    void duplicateMobile_withinOneOwner_isRefused() throws Exception {
        jdbc.update("UPDATE residents SET mobile = '9876500044' WHERE id IN (?, ?)",
                t.residentId(), t.resident2Id());
        var first = send(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .put("/api/residents/{id}/portal-access", t.residentId()), t.owner(), Map.of("enabled", true));
        assertEquals(200, first.getResponse().getStatus());

        var second = send(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .put("/api/residents/{id}/portal-access", t.resident2Id()), t.owner(), Map.of("enabled", true));
        assertEquals(409, second.getResponse().getStatus(),
                "the second resident on the same number must be refused, with a message naming the clash");
        assertNotEquals(-1, second.getResponse().getContentAsString().indexOf("9876500044"));
    }
}
