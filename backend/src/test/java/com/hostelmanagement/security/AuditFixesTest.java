package com.hostelmanagement.security;

import com.hostelmanagement.auth.RefreshCookies;
import com.hostelmanagement.support.PaymentIntegrationTestBase;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MvcResult;

import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** Regression tests for the security findings in docs/CURRENT_STATE_ANALYSIS.md, section 10.2. */
class AuditFixesTest extends PaymentIntegrationTestBase {

    private static final String PASSWORD = "Hostel@2026";

    @Autowired
    private PasswordEncoder passwords;

    private MvcResult signIn(String identifier, String password) throws Exception {
        return mvc.perform(post("/api/auth/sign-in").with(freshIp()).contentType("application/json")
                .content(json.writeValueAsString(Map.of("identifier", identifier, "password", password)))).andReturn();
    }

    private String staffEmail() {
        AuthUser user = makeUser(t, "OWNER", Set.of());
        jdbc.update("UPDATE users SET password_hash = ? WHERE id = ?", passwords.encode(PASSWORD), user.userId());
        return jdbc.queryForObject("SELECT email FROM users WHERE id = ?", String.class, user.userId());
    }

    private String residentMobile(String mobile) throws Exception {
        long bed = bed(room(t.hostelId(), floor(building(t.hostelId())), "7" + mobile.substring(7)), "A");
        admit(t.residentId(), t.hostelId(), bed, null);
        enablePortal(t.residentId(), mobile);
        sendAsResident(put("/api/resident/password"), t.residentId(), Map.of("newPassword", PASSWORD));
        return mobile;
    }

    private MvcResult refresh(String path, Cookie cookie) throws Exception {
        return mvc.perform(post(path).with(freshIp()).cookie(cookie)).andReturn();
    }

    private void assertReuseEndsEverySession(String path, String cookieName, String table, Cookie first) throws Exception {
        Cookie second = refresh(path, first).getResponse().getCookie(cookieName);
        // Outside the grace period allowed for two tabs refreshing at once
        jdbc.update("UPDATE " + table + " SET revoked_at = revoked_at - INTERVAL 1 MINUTE WHERE revoked_at IS NOT NULL");

        assertEquals(401, refresh(path, first).getResponse().getStatus(), "the stolen, already-used token");
        assertEquals(401, refresh(path, second).getResponse().getStatus(), "the rotated token must be revoked too");
    }

    @Test
    @DisplayName("B1: reusing a rotated staff refresh token revokes the whole family")
    void staffReuse() throws Exception {
        Cookie first = signIn(staffEmail(), PASSWORD).getResponse().getCookie(RefreshCookies.STAFF);
        assertReuseEndsEverySession("/api/auth/refresh", RefreshCookies.STAFF, "refresh_tokens", first);
    }

    @Test
    @DisplayName("B1: reusing a rotated resident refresh token revokes the whole family")
    void residentReuse() throws Exception {
        Cookie first = signIn(residentMobile("9855500101"), PASSWORD).getResponse().getCookie(RefreshCookies.RESIDENT);
        assertReuseEndsEverySession("/api/resident/auth/refresh", RefreshCookies.RESIDENT, "resident_refresh_tokens", first);
    }

    @Test
    @DisplayName("B1: two tabs refreshing at the same moment do not sign the user out")
    void simultaneousRefresh() throws Exception {
        Cookie first = signIn(staffEmail(), PASSWORD).getResponse().getCookie(RefreshCookies.STAFF);
        Cookie second = refresh("/api/auth/refresh", first).getResponse().getCookie(RefreshCookies.STAFF);

        assertEquals(401, refresh("/api/auth/refresh", first).getResponse().getStatus());
        assertEquals(200, refresh("/api/auth/refresh", second).getResponse().getStatus());
    }

    private Map<String, Object> admission(long bed, boolean advance) {
        var body = new java.util.HashMap<String, Object>(Map.of("residentId", t.residentId(), "bedId", bed,
                "admissionDate", java.time.LocalDate.now().toString(), "sendWhatsApp", false));
        if (advance) {
            body.put("advancePayment", Map.of("amount", 500, "method", "CASH"));
        }
        return body;
    }

    @Test
    @DisplayName("B2: recording an advance at admission needs permission to collect payments")
    void advanceNeedsCollectPermission() throws Exception {
        long bed = bed(room(t.hostelId(), floor(building(t.hostelId())), "801"), "A");
        AuthUser clerk = makeUser(t, "MANAGER", Set.of(Permissions.RESIDENT_VIEW, Permissions.RESIDENT_MANAGE), t.hostelId());
        var request = org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/admissions");

        assertEquals(403, send(request, clerk, admission(bed, true)).getResponse().getStatus());
        assertEquals(0, paymentCount(t.residentId()));
        assertEquals(201, send(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/admissions"),
                clerk, admission(bed, false)).getResponse().getStatus(), "admitting without an advance is still allowed");
    }
}
