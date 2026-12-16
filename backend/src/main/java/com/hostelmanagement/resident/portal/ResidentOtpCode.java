package com.hostelmanagement.resident.portal;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

/**
 * One sign-in challenge.
 *
 * <p>A row with {@code residentId == null} is a decoy, written when the mobile belongs to nobody. Decoys
 * exist so an unknown number is indistinguishable from a known one: the caller gets the same response, the
 * same challenge id and the same failure on verify.
 */
@Getter
@Setter
@Entity
@Table(name = "resident_otp_codes")
public class ResidentOtpCode {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Opaque handle given to the caller; the mobile is never echoed back. */
    @Column(name = "challenge_id", nullable = false, length = 36)
    private String challengeId;

    /** Null for a decoy challenge. */
    @Column(name = "resident_id")
    private Long residentId;

    @Column(name = "mobile_normalized", nullable = false, length = 20)
    private String mobileNormalized;

    /** HMAC-SHA256(pepper, challengeId + ":" + code) — never a bare digest of a six-digit code. */
    @Column(name = "code_hash", nullable = false, length = 64)
    private String codeHash;

    @Column(name = "purpose", nullable = false, length = 20)
    private String purpose = "LOGIN";

    @Column(name = "attempts", nullable = false)
    private int attempts;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "consumed_at")
    private Instant consumedAt;

    /** Set when the correct code was supplied, which is the only point a selection token is issued. */
    @Column(name = "verified_at")
    private Instant verifiedAt;

    /**
     * SHA-256 of the single-use token handed out when one number matches residents of several owners.
     * The challenge id cannot serve this purpose: it is given to whoever requested the code, so using it
     * would let someone who never received the code pick a resident and sign in.
     */
    @Column(name = "selection_hash", length = 64)
    private String selectionHash;

    @Column(name = "created_ip", length = 45)
    private String createdIp;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    void onCreate() {
        createdAt = Instant.now();
    }

    public boolean isDecoy() {
        return residentId == null;
    }
}
