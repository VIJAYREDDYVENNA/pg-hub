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

    @Autowired
    private com.hostelmanagement.notification.NotificationService notifications;

    @Test
    @DisplayName("B3: balances and deposits are hidden without permission to view payments")
    void moneyHiddenWithoutPaymentView() throws Exception {
        long bed = bed(room(t.hostelId(), floor(building(t.hostelId())), "802"), "A");
        admit(t.residentId(), t.hostelId(), bed, null);
        invoice("6000");
        AuthUser clerk = makeUser(t, "MANAGER", Set.of(Permissions.RESIDENT_VIEW), t.hostelId());
        AuthUser cashier = makeUser(t, "MANAGER", Set.of(Permissions.RESIDENT_VIEW, Permissions.PAYMENT_VIEW), t.hostelId());

        var profile = body(getAs(clerk, "/api/residents/{id}", t.residentId()));
        org.junit.jupiter.api.Assertions.assertTrue(profile.path("balance").isNull(), profile.toString());
        org.junit.jupiter.api.Assertions.assertTrue(profile.path("currentAdmission").path("securityDeposit").isNull());
        var row = body(getAs(clerk, "/api/residents?hostelId={h}", t.hostelId())).path("content").get(0);
        org.junit.jupiter.api.Assertions.assertTrue(row.path("outstandingAmount").isNull(), row.toString());
        var stay = body(getAs(clerk, "/api/admissions")).path("content").get(0);
        org.junit.jupiter.api.Assertions.assertTrue(stay.path("securityDeposit").isNull(), stay.toString());

        var allowed = body(getAs(cashier, "/api/residents/{id}", t.residentId()));
        assertEquals(6000, allowed.path("balance").path("outstanding").asInt());
        assertEquals(5000, allowed.path("currentAdmission").path("securityDeposit").asInt());

        notifications.notifyHostel(t.ownerId(), t.hostelId(), "PAYMENT_RECEIVED", "Paid", "Rs. 6000", "/payments", "b3-" + bed);
        notifications.notifyHostel(t.ownerId(), t.hostelId(), "NEW_ADMISSION", "Admitted", "Room 802", "/residents", "b3n-" + bed);
        assertEquals(1, notificationCount(clerk), "no payment notifications");
        assertEquals(2, notificationCount(cashier));
    }

    private int notificationCount(AuthUser user) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM notifications WHERE user_id = ?", Integer.class, user.userId());
    }

    private int passwordSignIn(String identifier, String ip) throws Exception {
        return passwordSignIn(identifier, ip, PASSWORD);
    }

    private int passwordSignIn(String identifier, String ip, String password) throws Exception {
        return mvc.perform(post("/api/auth/sign-in").with(r -> {
            r.setRemoteAddr(ip);
            return r;
        }).contentType("application/json")
                .content(json.writeValueAsString(Map.of("identifier", identifier, "password", password))))
                .andReturn().getResponse().getStatus();
    }

    @Test
    @DisplayName("B4: five wrong passwords lock out that guesser, not the resident")
    void passwordLockout() throws Exception {
        String mobile = residentMobile("9855500201");
        for (int i = 0; i < 5; i++) {
            assertEquals(401, passwordSignIn(mobile, "10.44.0.1", "wrong-password"));
        }
        assertEquals(401, passwordSignIn(mobile, "10.44.0.1"), "locked, even with the right password");
        assertEquals(200, passwordSignIn(mobile, "10.44.0.2"), "the resident elsewhere is not locked out");
    }

    @Test
    @DisplayName("B4: different spellings of one number share one rate limit")
    void numberNormalisedBeforeLimit() throws Exception {
        String[] spellings = {"9855500202", "+919855500202", "91 9855500202", "98555 00202", "98555-00202", "+91-98555-00202"};
        for (int i = 0; i < 10; i++) {
            passwordSignIn(spellings[i % spellings.length], "10.45.0." + i, "wrong-password");
        }
        assertEquals(429, passwordSignIn("(98555) 00202", "10.45.1.1", "wrong-password"));
    }

    @Test
    @DisplayName("B4: wrong sign-in codes spend the code but do not lock the account")
    void wrongCodesDoNotLockAccount() throws Exception {
        String mobile = residentMobile("9855500203");
        var challenge = body(mvc.perform(post("/api/resident/auth/otp").with(freshIp()).contentType("application/json")
                .content(json.writeValueAsString(Map.of("mobile", mobile)))).andReturn());
        String wrong = "000000".equals(challenge.path("devCode").asText()) ? "000001" : "000000";
        for (int i = 0; i < 5; i++) {
            mvc.perform(post("/api/resident/auth/verify").with(freshIp()).contentType("application/json")
                    .content(json.writeValueAsString(Map.of("challengeId", challenge.path("challengeId").asText(), "code", wrong))));
        }
        assertEquals(200, passwordSignIn(mobile, "10.46.0.1"));
    }

    @Test
    @DisplayName("B5: a locked staff account answers exactly like an unknown e-mail")
    void lockedAccountIsNotRevealed() throws Exception {
        String email = staffEmail();
        for (int i = 0; i < 5; i++) {
            signIn(email, "wrong-password");
        }
        var locked = body(signIn(email, PASSWORD));
        var unknown = body(signIn("nobody-b5@test.dev", PASSWORD));
        assertEquals(unknown.path("code").asText(), locked.path("code").asText());
        assertEquals(unknown.path("message").asText(), locked.path("message").asText());
    }

    @Autowired
    private com.hostelmanagement.payments.online.PaymentLinkService payLinks;

    @Test
    @DisplayName("B6: a suspended owner's pay links stop working")
    void payLinkRefusedForSuspendedOwner() throws Exception {
        long invoiceId = invoice("1000");
        var link = body(send(post("/api/online-payments/invoices/{id}/links", invoiceId), t.owner(), null));
        String token = link.path("url").asText().replaceAll(".*/pay/", "");
        var open = org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/public/pay/{t}", token);
        assertEquals(200, mvc.perform(open.with(freshIp())).andReturn().getResponse().getStatus());

        jdbc.update("UPDATE owners SET status = 'SUSPENDED' WHERE id = ?", t.ownerId());

        assertEquals(404, mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .get("/api/public/pay/{t}", token).with(freshIp())).andReturn().getResponse().getStatus());
    }

    @Test
    @DisplayName("B7: a manager cannot change the payment details that apply to hostels outside their access")
    void managerCannotChangeOwnerWideDetails() throws Exception {
        AuthUser manager = makeUser(t, "MANAGER", Set.of(Permissions.SETTINGS_MANAGE), t.hostelId());
        var body = Map.of("acceptsCash", true, "acceptsUpi", false, "acceptsBankTransfer", false, "acceptsOnline", true);
        var put = org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/payment-settings");
        assertEquals(403, send(put, manager, body).getResponse().getStatus(), "the owner-wide default");
        assertEquals(404, send(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .put("/api/payment-settings?hostelId=" + t.hostel2Id()), manager, body).getResponse().getStatus(), "a hostel they cannot access");
        assertEquals(200, send(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .put("/api/payment-settings?hostelId=" + t.hostelId()), manager, body).getResponse().getStatus(), "their own hostel");
        assertEquals(200, send(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .put("/api/payment-settings"), t.owner(), body).getResponse().getStatus(), "the owner");
    }

    @Test
    @DisplayName("B8: after a transfer across hostels, ID documents follow the resident")
    void documentsFollowTheResident() throws Exception {
        long bed = bed(room(t.hostelId(), floor(building(t.hostelId())), "803"), "A");
        long admission = admit(t.residentId(), t.hostelId(), bed, null);
        long newBed = bed(room(t.hostel2Id(), floor(building(t.hostel2Id())), "804"), "A");
        AuthUser owner = t.owner();
        AuthUser oldStaff = makeUser(t, "MANAGER", Set.of(Permissions.RESIDENT_VIEW), t.hostelId());
        AuthUser newStaff = makeUser(t, "MANAGER", Set.of(Permissions.RESIDENT_VIEW), t.hostel2Id());
        var png = new org.springframework.mock.web.MockMultipartFile("file", "id.png", "image/png",
                new byte[] {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n', 0, 0, 0, 0});
        var uploaded = body(mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .multipart("/api/residents/{id}/documents", t.residentId()).file(png).param("category", "AADHAAR").with(as(owner))).andReturn());
        long file = uploaded.path("id").asLong();
        jdbc.update("INSERT INTO document_requests (owner_id, hostel_id, resident_id, doc_type, label, status, created_at, updated_at) "
                + "VALUES (?, ?, ?, 'AADHAAR', 'Aadhaar', 'REQUESTED', NOW(6), NOW(6))", t.ownerId(), t.hostelId(), t.residentId());
        assertEquals(200, getAs(oldStaff, "/api/files/{id}", file).getResponse().getStatus(), uploaded.toString());

        assertEquals(200, send(post("/api/admissions/{id}/transfer", admission), owner,
                Map.of("newBedId", newBed, "transferDate", java.time.LocalDate.now().toString())).getResponse().getStatus());

        assertEquals(200, getAs(newStaff, "/api/files/{id}", file).getResponse().getStatus(), "new hostel staff");
        assertEquals(404, getAs(oldStaff, "/api/files/{id}", file).getResponse().getStatus(), "old hostel staff");
        assertEquals(t.hostel2Id(), jdbc.queryForObject("SELECT hostel_id FROM document_requests WHERE resident_id = ?",
                Long.class, t.residentId()), "document requests move too");
    }

    @Autowired
    private com.hostelmanagement.payments.BillingScheduler billing;

    @Autowired
    private com.hostelmanagement.notification.whatsapp.WhatsAppService whatsApp;

    private long pastDueRent(String status) {
        long invoiceId = invoice(t, t.hostelId(), t.residentId(), "1000", java.time.LocalDate.now().minusDays(10));
        jdbc.update("UPDATE invoices SET status = ?, invoice_type = 'RENT' WHERE id = ?", status, invoiceId);
        return invoiceId;
    }

    private void lateFee(String amount) {
        jdbc.update("INSERT INTO owner_settings (owner_id, late_fee_amount, updated_at) VALUES (?, ?, NOW(6)) "
                + "ON DUPLICATE KEY UPDATE late_fee_amount = VALUES(late_fee_amount)", t.ownerId(), amount);
    }

    private int lateFees(long invoiceId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM invoice_items WHERE invoice_id = ? AND item_type = 'LATE_FEE'",
                Integer.class, invoiceId);
    }

    @Test
    @DisplayName("B13: an invoice already marked overdue gets the late fee, once")
    void lateFeeAppliesOnceToOverdueInvoices() {
        lateFee("100");
        long invoiceId = pastDueRent("OVERDUE");

        billing.runBilling();
        billing.runBilling();

        assertEquals(1, lateFees(invoiceId));
    }

    @Test
    @DisplayName("B12: a suspended owner is not billed")
    void suspendedOwnerIsNotBilled() {
        lateFee("100");
        long invoiceId = pastDueRent("PENDING");
        jdbc.update("UPDATE owners SET status = 'SUSPENDED' WHERE id = ?", t.ownerId());

        billing.runBilling();

        assertEquals(0, lateFees(invoiceId));
        assertEquals("PENDING", invoiceStatus(invoiceId));
    }

    @Test
    @DisplayName("B11: a failed reminder is not retried once the invoice is paid")
    void paidReminderIsNotRetried() {
        long invoiceId = pastDueRent("PAID");
        jdbc.update("UPDATE invoices SET amount_paid = total_amount WHERE id = ?", invoiceId);
        long message = insert("INSERT INTO whatsapp_messages (owner_id, hostel_id, resident_id, to_phone, template_code, body, "
                + "status, simulated, attempts, next_attempt_at, related_type, related_id, created_at, updated_at) VALUES "
                + "(?, ?, ?, '919000000000', 'RENT_REMINDER', 'x', 'FAILED', 1, 1, NOW(6) - INTERVAL 1 DAY, 'INVOICE', ?, "
                + "NOW(6), NOW(6))", t.ownerId(), t.hostelId(), t.residentId(), invoiceId);

        whatsApp.retryFailed();

        assertEquals("FAILED", jdbc.queryForObject("SELECT status FROM whatsapp_messages WHERE id = ?", String.class, message));
        assertEquals(1, jdbc.queryForObject("SELECT attempts FROM whatsapp_messages WHERE id = ?", Integer.class, message));
    }

    @Test
    @DisplayName("B14: admitting a resident again clears the previous portal access end date")
    void readmissionClearsPortalExpiry() throws Exception {
        enablePortal(t.residentId(), "9812300014");
        jdbc.update("UPDATE resident_logins SET access_expires_on = '2020-01-01' WHERE resident_id = ?", t.residentId());
        long bed = bed(room(t.hostelId(), floor(building(t.hostelId())), "814"), "A");

        var result = send(post("/api/admissions"), t.owner(), Map.of("residentId", t.residentId(), "bedId", bed,
                "admissionDate", java.time.LocalDate.now().toString(), "monthlyRent", "5000", "securityDeposit", "0",
                "billingCycle", "MONTHLY", "sendWhatsApp", false));

        assertEquals(2, result.getResponse().getStatus() / 100, result.getResponse().getContentAsString());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM resident_logins WHERE resident_id = ? "
                + "AND access_expires_on IS NOT NULL", Integer.class, t.residentId()));
    }
}
