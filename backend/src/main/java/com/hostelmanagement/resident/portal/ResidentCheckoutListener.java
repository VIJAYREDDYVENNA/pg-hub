package com.hostelmanagement.resident.portal;

import com.hostelmanagement.common.AppClock;
import com.hostelmanagement.notification.whatsapp.WhatsAppService;
import com.hostelmanagement.resident.ResidentRepository;
import com.hostelmanagement.subscription.EntitlementService;
import com.hostelmanagement.subscription.Features;
import com.hostelmanagement.common.events.DomainEvents.AdmissionCreated;
import com.hostelmanagement.common.events.DomainEvents.ResidentCheckedOut;
import com.hostelmanagement.owner.OwnerSettingsService;
import com.hostelmanagement.vacate.VacateRequestService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Tidies up the resident portal when someone actually leaves.
 *
 * <p>Hanging off the existing checkout event rather than editing {@code AdmissionService} keeps the
 * checkout path — which moves deposits and cancels invoices — free of portal concerns.
 *
 * <p>No session is revoked here. {@code ResidentPrincipalLoader} re-reads the admission on every request,
 * so the portal turns read-only by itself within one access-token lifetime; all this does is set the date
 * that read-only access finally lapses.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ResidentCheckoutListener {

    private final ResidentLoginRepository logins;
    private final VacateRequestService vacateRequests;
    private final OwnerSettingsService ownerSettings;
    private final ResidentRepository residents;
    private final EntitlementService entitlements;
    private final WhatsAppService whatsApp;
    private final AppClock clock;

    /**
     * Admitting a resident gives them app access, so they can sign in with a code sent to their mobile. Someone
     * whose access staff turned off stays off; a resident admitted again must not stay locked out by the end date
     * of their previous stay. Runs inside the admission's transaction, so the two succeed or fail together.
     */
    @EventListener
    public void onAdmission(AdmissionCreated e) {
        logins.findById(e.residentId()).ifPresentOrElse(login -> login.setAccessExpiresOn(null),
                () -> grantAccess(e.ownerId(), e.residentId()));
    }

    private void grantAccess(Long ownerId, Long residentId) {
        if (!entitlements.isEnabled(ownerId, Features.RESIDENT_PORTAL)) {
            return;
        }
        residents.findById(residentId)
                .filter(r -> r.getMobile() != null && !r.getMobile().isBlank())
                .ifPresent(r -> {
                    String mobile = whatsApp.normalizePhone(r.getMobile());
                    // One enabled login per number in an account; a shared number is left for staff to decide.
                    boolean taken = logins.findByMobileNormalizedAndAccessEnabledTrue(mobile).stream()
                            .anyMatch(other -> other.getOwnerId().equals(ownerId));
                    if (taken) {
                        return;
                    }
                    ResidentLogin login = new ResidentLogin();
                    login.setResidentId(residentId);
                    login.setOwnerId(ownerId);
                    login.setMobileNormalized(mobile);
                    login.setEnabledAt(clock.now());
                    logins.save(login);
                });
    }

    @TransactionalEventListener
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void onCheckout(ResidentCheckedOut e) {
        try {
            // An approved request has served its purpose once the resident has gone; leaving it open
            // would keep it on the staff list for ever.
            vacateRequests.closeOnCheckout(e.admissionId());

            int graceDays = ownerSettings.forOwner(e.ownerId()).getPortalGraceDays();
            logins.findById(e.residentId()).ifPresent(login -> {
                login.setAccessExpiresOn(e.checkoutDate().plusDays(graceDays));
                logins.save(login);
            });
        } catch (RuntimeException ex) {
            // Never let portal housekeeping undo a completed checkout.
            log.error("Could not close down portal access after checkout of admission {}", e.admissionId(), ex);
        }
    }
}
