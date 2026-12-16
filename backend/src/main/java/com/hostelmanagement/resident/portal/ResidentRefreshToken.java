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
 * Resident session token. Deliberately a separate table from {@code refresh_tokens} rather than making that
 * table's subject polymorphic: the staff table keeps its foreign key to {@code users}, and the
 * password-change-revokes-all-sessions path is left untouched. The rotation algorithm is shared in Java.
 */
@Getter
@Setter
@Entity
@Table(name = "resident_refresh_tokens")
public class ResidentRefreshToken {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "resident_id", nullable = false)
    private Long residentId;

    /** SHA-256 of the opaque token; the raw token only exists in the HttpOnly cookie. */
    @Column(name = "token_hash", nullable = false, length = 64)
    private String tokenHash;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "revoked_at")
    private Instant revokedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    void onCreate() {
        createdAt = Instant.now();
    }
}
