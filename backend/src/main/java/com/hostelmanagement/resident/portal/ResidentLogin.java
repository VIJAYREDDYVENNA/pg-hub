package com.hostelmanagement.resident.portal;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.time.LocalDate;

/**
 * A resident's access to the resident portal. The row exists only once a manager or owner has granted it;
 * there is no self-registration.
 *
 * <p>The generated {@code enabled_mobile} column in the database enforces one enabled login per number per
 * owner. It is not mapped here — Hibernate's {@code validate} mode tolerates extra database columns, and
 * mapping a generated column only invites accidental writes.
 */
@Getter
@Setter
@Entity
@Table(name = "resident_logins")
public class ResidentLogin {

    /** The resident is the identity; there is no separate login id. */
    @Id
    @Column(name = "resident_id")
    private Long residentId;

    @Column(name = "owner_id", nullable = false)
    private Long ownerId;

    /** Login key, normalised by the same routine WhatsApp uses. Re-synced when staff edit the mobile. */
    @Column(name = "mobile_normalized", nullable = false, length = 20)
    private String mobileNormalized;

    /**
     * Optional. Null means this resident signs in with a one-time code only, which is also the way back
     * in for anyone who forgets their password — residents often have no e-mail to send a reset link to.
     */
    @Column(name = "password_hash", length = 100)
    private String passwordHash;

    @Column(name = "password_changed_at")
    private Instant passwordChangedAt;

    @Column(name = "access_enabled", nullable = false)
    private boolean accessEnabled = true;

    /** Set on checkout to the last day of the read-only grace period; null during a live stay. */
    @Column(name = "access_expires_on")
    private LocalDate accessExpiresOn;

    @Column(name = "enabled_by")
    private Long enabledBy;

    @Column(name = "enabled_at", nullable = false)
    private Instant enabledAt;

    @Column(name = "disabled_by")
    private Long disabledBy;

    @Column(name = "disabled_at")
    private Instant disabledAt;

    @Column(name = "last_login_at")
    private Instant lastLoginAt;

    @Column(name = "failed_attempts", nullable = false)
    private int failedAttempts;

    @Column(name = "locked_until")
    private Instant lockedUntil;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        createdAt = now;
        updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }
}
