package com.hostelmanagement.resident.portal;

import com.hostelmanagement.config.AppProperties;
import com.hostelmanagement.common.ApiException;
import com.hostelmanagement.common.AppClock;
import com.hostelmanagement.common.audit.AuditService;
import com.hostelmanagement.notification.whatsapp.WhatsAppService;
import com.hostelmanagement.resident.Resident;
import com.hostelmanagement.resident.ResidentRepository;
import com.hostelmanagement.security.CurrentUser;
import com.hostelmanagement.security.HostelAccessService;
import com.hostelmanagement.security.Permissions;
import com.hostelmanagement.subscription.EntitlementService;
import com.hostelmanagement.subscription.Features;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Map;

/**
 * Staff side of resident portal access: who may sign in to the resident app.
 *
 * <p>Managers do this for the hostels they are assigned to — they are the "supervisors" of this feature —
 * and owners can do it anywhere, because {@code AuthUser.has} grants owners every permission.
 */
@Service
@RequiredArgsConstructor
public class ResidentPortalAccessService {

    private final ResidentLoginRepository logins;
    private final ResidentRepository residents;
    private final ResidentAuthService authService;
    private final HostelAccessService hostelAccess;
    private final EntitlementService entitlements;
    private final WhatsAppService whatsApp;
    private final AuditService auditService;
    private final AppClock clock;
    private final AppProperties props;

    public record PortalAccessDto(Long residentId, boolean enabled, String mobile, Instant lastLoginAt,
                                  Instant enabledAt, LocalDate accessExpiresOn, boolean lockedOut) {
    }

    @Transactional(readOnly = true)
    public PortalAccessDto get(Long residentId) {
        Resident r = accessible(residentId);
        return logins.findById(residentId)
                .map(l -> new PortalAccessDto(residentId, l.isAccessEnabled(), l.getMobileNormalized(),
                        l.getLastLoginAt(), l.getEnabledAt(), l.getAccessExpiresOn(),
                        l.getLockedUntil() != null && l.getLockedUntil().isAfter(clock.now())))
                .orElseGet(() -> new PortalAccessDto(residentId, false, whatsApp.normalizePhone(r.getMobile()),
                        null, null, null, false));
    }

    @Transactional
    public PortalAccessDto set(Long residentId, boolean enabled) {
        CurrentUser.require(Permissions.RESIDENT_PORTAL_MANAGE);
        Resident r = accessible(residentId);
        Long actor = CurrentUser.get().userId();
        entitlements.require(r.getOwnerId(), Features.RESIDENT_PORTAL);

        ResidentLogin login = logins.findById(residentId).orElseGet(() -> {
            ResidentLogin fresh = new ResidentLogin();
            fresh.setResidentId(residentId);
            fresh.setOwnerId(r.getOwnerId());
            fresh.setEnabledAt(clock.now());
            return fresh;
        });
        if (enabled) {
            if (r.getMobile() == null || r.getMobile().isBlank()) {
                throw ApiException.badRequest("Add a mobile number to this resident before giving them app access.");
            }
            login.setMobileNormalized(whatsApp.normalizePhone(r.getMobile()));
            login.setAccessEnabled(true);
            login.setAccessExpiresOn(null);
            login.setEnabledBy(actor);
            login.setEnabledAt(clock.now());
            login.setFailedAttempts(0);
            login.setLockedUntil(null);
        } else {
            login.setAccessEnabled(false);
            login.setDisabledBy(actor);
            login.setDisabledAt(clock.now());
        }
        save(login, r);

        if (!enabled) {
            // Withdrawing access must end sessions now, not at the next token expiry.
            authService.revokeAllSessions(residentId);
        }
        auditService.log(enabled ? "RESIDENT_PORTAL_ENABLED" : "RESIDENT_PORTAL_DISABLED",
                "RESIDENT", residentId, r.getFullName());
        return get(residentId);
    }

    /** What happened to the message carrying the sign-in link. */
    public record InviteDto(String status, String error, String link) {
    }

    /** Turns app access on and sends the resident the sign-in link on WhatsApp. */
    @Transactional
    public InviteDto invite(Long residentId) {
        set(residentId, true);
        Resident r = accessible(residentId);
        String link = props.frontendBaseUrl().replaceAll("/+$", "") + "/resident/code";
        var sent = whatsApp.send(new WhatsAppService.SendCommand(r.getOwnerId(), r.getHostelId(), residentId, null,
                "APP_ACCESS", Map.of("link", link), null, "RESIDENT_LOGIN", residentId, CurrentUser.get().userId()));
        return new InviteDto(sent.getStatus(), sent.getErrorMessage(), link);
    }

    /**
     * Keeps the login key in step when staff edit a resident's mobile, and ends live sessions.
     *
     * <p>Without this the old number would keep working: it is still the key in {@code resident_logins},
     * so whoever now holds that phone could request a code and sign in as this resident.
     */
    @Transactional
    public void onMobileChanged(Resident resident) {
        logins.findById(resident.getId()).ifPresent(login -> {
            String updated = whatsApp.normalizePhone(resident.getMobile());
            if (updated.equals(login.getMobileNormalized())) {
                return;
            }
            login.setMobileNormalized(updated);
            save(login, resident);
            authService.revokeAllSessions(resident.getId());
            auditService.log("RESIDENT_PORTAL_MOBILE_CHANGED", "RESIDENT", resident.getId(),
                    "sessions ended because the mobile number changed");
        });
    }

    /** A deleted resident can no longer sign in. */
    public void onResidentDeleted(Resident resident) {
        logins.findById(resident.getId()).ifPresent(login -> {
            login.setAccessEnabled(false);
            login.setDisabledBy(CurrentUser.get().userId());
            login.setDisabledAt(clock.now());
            save(login, resident);
            authService.revokeAllSessions(resident.getId());
        });
    }

    private void save(ResidentLogin login, Resident resident) {
        try {
            logins.save(login);
            logins.flush();
        } catch (DataIntegrityViolationException e) {
            // uk_rlogin_enabled_mobile: one enabled login per number within an owner account.
            throw ApiException.conflict("Another resident in this account already uses "
                    + resident.getMobile() + " for app access. Turn theirs off first, or correct the number.");
        }
    }

    private Resident accessible(Long residentId) {
        Resident r = residents.findById(residentId).orElseThrow(() -> ApiException.notFound("Resident"));
        hostelAccess.checkEntity(r.getHostelId(), "Resident");
        return r;
    }
}
