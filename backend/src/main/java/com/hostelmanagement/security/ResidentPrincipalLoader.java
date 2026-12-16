package com.hostelmanagement.security;

import com.hostelmanagement.common.AppClock;
import com.hostelmanagement.subscription.EntitlementService;
import com.hostelmanagement.subscription.Features;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.Optional;

/**
 * Resolves the resident behind an access token on every request, mirroring {@link PrincipalLoader}.
 *
 * <p>Re-reading the whole picture per request is what makes revocation almost free: disabling portal access,
 * suspending the owner account, dropping the plan feature, soft-deleting the hostel or checking the resident
 * out all take effect within one access-token lifetime without anyone having to hunt down live sessions.
 * Only three events revoke refresh tokens explicitly (access disabled, mobile changed, OTP lockout).
 */
@Component
@RequiredArgsConstructor
public class ResidentPrincipalLoader {

    private final JdbcTemplate jdbc;
    private final EntitlementService entitlements;
    private final AppClock clock;

    private static final String SQL = """
            SELECT r.id             AS resident_id,
                   r.owner_id       AS owner_id,
                   r.hostel_id      AS hostel_id,
                   r.full_name      AS full_name,
                   r.mobile         AS mobile,
                   r.status         AS resident_status,
                   l.access_expires_on AS access_expires_on,
                   l.locked_until   AS locked_until,
                   a.id             AS admission_id
              FROM resident_logins l
              JOIN residents r ON r.id = l.resident_id
              JOIN owners   o ON o.id = r.owner_id
              JOIN hostels  h ON h.id = r.hostel_id
              LEFT JOIN admissions a ON a.resident_id = r.id AND a.status = 'ACTIVE'
             WHERE l.resident_id = ?
               AND l.access_enabled = TRUE
               AND o.status = 'ACTIVE'
               AND h.deleted_at IS NULL
            """;

    @Transactional(readOnly = true)
    public Optional<ResidentPrincipal> load(Long residentId, Long tokenOwnerId) {
        Row row;
        try {
            row = jdbc.queryForObject(SQL, (rs, n) -> new Row(
                    rs.getLong("resident_id"),
                    rs.getLong("owner_id"),
                    rs.getLong("hostel_id"),
                    rs.getString("full_name"),
                    rs.getString("mobile"),
                    rs.getString("resident_status"),
                    rs.getDate("access_expires_on") == null ? null : rs.getDate("access_expires_on").toLocalDate(),
                    rs.getTimestamp("locked_until") == null ? null : rs.getTimestamp("locked_until").toInstant(),
                    rs.getObject("admission_id", Long.class)), residentId);
        } catch (EmptyResultDataAccessException e) {
            return Optional.empty();
        }
        if (row == null) {
            return Optional.empty();
        }
        // The owner is pinned in the token; a mismatch means the resident was moved between owner accounts.
        if (tokenOwnerId != null && !tokenOwnerId.equals(row.ownerId())) {
            return Optional.empty();
        }
        if (row.lockedUntil() != null && row.lockedUntil().isAfter(clock.now())) {
            return Optional.empty();
        }
        LocalDate today = clock.today();
        if (row.accessExpiresOn() != null && today.isAfter(row.accessExpiresOn())) {
            return Optional.empty();
        }
        if (!entitlements.isEnabled(row.ownerId(), Features.RESIDENT_PORTAL)) {
            return Optional.empty();
        }
        if ("INACTIVE".equals(row.residentStatus())) {
            return Optional.empty();
        }
        // An active admission means a live stay. A REGISTERED resident has not been admitted yet but may
        // already have a deposit invoice to settle, so they are not read-only; everyone else without an
        // active admission has checked out and is inside the grace window.
        boolean readOnly = row.admissionId() == null && !"REGISTERED".equals(row.residentStatus());
        return Optional.of(new ResidentPrincipal(row.residentId(), row.ownerId(), row.hostelId(),
                row.admissionId(), row.fullName(), row.mobile(), readOnly));
    }

    private record Row(Long residentId, Long ownerId, Long hostelId, String fullName, String mobile,
                       String residentStatus, LocalDate accessExpiresOn, java.time.Instant lockedUntil,
                       Long admissionId) {
    }
}
