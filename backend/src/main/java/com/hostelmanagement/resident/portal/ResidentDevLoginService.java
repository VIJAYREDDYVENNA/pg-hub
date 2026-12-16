package com.hostelmanagement.resident.portal;

import com.hostelmanagement.common.ApiException;
import com.hostelmanagement.common.AppClock;
import com.hostelmanagement.config.AppProperties;
import com.hostelmanagement.resident.portal.ResidentAuthController.DevResident;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Signs in as a resident without a one-time code, for development.
 *
 * <p>A WhatsApp authentication template has to be approved by Meta before codes can actually be delivered,
 * which would otherwise make the resident app untestable. What this skips is the delivery of the code —
 * <strong>not</strong> the supervisor's decision: only residents a manager or owner has already granted
 * access to can be signed in as, so onboarding is still the path under test.
 *
 * <p>Two independent guards: the {@code app.resident-portal.dev-login} switch, off unless set, and a refusal
 * to work under the {@code prod} profile whatever the switch says. {@code ProfileGuard} additionally stops
 * the application from starting if the switch is on under {@code prod}, so a misconfiguration is loud rather
 * than silent.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ResidentDevLoginService {

    private final ResidentAuthService authService;
    private final NamedParameterJdbcTemplate jdbc;
    private final AppProperties props;
    private final Environment environment;
    private final AppClock clock;

    @Transactional(readOnly = true)
    public List<DevResident> residents() {
        requireEnabled();
        return jdbc.query("""
                SELECT r.id, r.full_name, r.mobile, h.name AS hostel_name, rm.room_number,
                       (SELECT a.id FROM admissions a WHERE a.resident_id = r.id AND a.status = 'ACTIVE') AS admission_id
                  FROM resident_logins l
                  JOIN residents r ON r.id = l.resident_id
                  JOIN owners    o ON o.id = r.owner_id
                  JOIN hostels   h ON h.id = r.hostel_id
                  LEFT JOIN admissions a ON a.resident_id = r.id AND a.status = 'ACTIVE'
                  LEFT JOIN bed_allocations al ON al.admission_id = a.id AND al.end_date IS NULL
                  LEFT JOIN beds b ON b.id = al.bed_id
                  LEFT JOIN rooms rm ON rm.id = b.room_id
                 WHERE l.access_enabled = TRUE
                   AND (l.access_expires_on IS NULL OR l.access_expires_on >= :today)
                   AND o.status = 'ACTIVE'
                   AND h.deleted_at IS NULL
                   AND r.status <> 'INACTIVE'
                 ORDER BY h.name, r.full_name
                 LIMIT 50
                """, new MapSqlParameterSource("today", java.sql.Date.valueOf(clock.today())),
                (rs, n) -> new DevResident(rs.getLong("id"), rs.getString("full_name"), rs.getString("mobile"),
                        rs.getString("hostel_name"), rs.getString("room_number"),
                        rs.getObject("admission_id") == null));
    }

    public ResidentAuthService.Session signIn(Long residentId) {
        requireEnabled();
        // Everything that decides whether a resident may sign in lives in the principal loader, which
        // startSession goes through, so this cannot grant access the real path would refuse.
        log.warn("Development sign-in used for resident {} — no one-time code was checked", residentId);
        return authService.startDevSession(residentId);
    }

    private void requireEnabled() {
        // Only where it is meant to be used (dev, and the automated tests), whatever the switch says
        if (environment.acceptsProfiles(Profiles.of("prod")) || !environment.acceptsProfiles(Profiles.of("dev", "test"))
                || !props.residentPortal().devLogin()) {
            // Reported as missing rather than forbidden: when it is off, it does not exist.
            throw ApiException.notFound("Endpoint");
        }
    }
}
