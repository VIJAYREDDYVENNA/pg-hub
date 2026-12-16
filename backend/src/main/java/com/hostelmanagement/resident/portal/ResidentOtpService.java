package com.hostelmanagement.resident.portal;

import com.hostelmanagement.auth.TokenHashing;
import com.hostelmanagement.common.ApiException;
import com.hostelmanagement.common.AppClock;
import com.hostelmanagement.config.AppProperties;
import com.hostelmanagement.notification.whatsapp.WhatsAppProvider;
import com.hostelmanagement.notification.whatsapp.WhatsAppService;
import com.hostelmanagement.resident.ResidentRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Issues and verifies the one-time codes residents sign in with.
 *
 * <p>The design goal is that an attacker holding only a phone number learns nothing. A request for an
 * unknown number produces a real challenge row (a "decoy") with a code nobody will ever receive, so the
 * response, the stored state and the eventual failure are identical to those for a real number. Every
 * failure — wrong code, expired code, unknown challenge, decoy, attempts exhausted — returns the same
 * error.
 *
 * <p>Codes are stored as {@code HMAC-SHA256(pepper, challengeId + ":" + code)}. A plain digest would be
 * useless: six digits is a keyspace of a million, brute-forced from a database dump instantly.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ResidentOtpService {

    private static final int CODE_DIGITS = 6;
    private static final Duration CODE_TTL = Duration.ofMinutes(10);
    private static final Duration RESEND_INTERVAL = Duration.ofSeconds(60);
    private static final int MAX_PER_HOUR = 5;
    private static final int MAX_VERIFY_ATTEMPTS = 5;
    /** How long a verified caller has to pick which of their profiles to sign in as. */
    private static final Duration SELECTION_WINDOW = Duration.ofMinutes(2);
    private static final int REQUESTS_PER_MINUTE_PER_IP = 10;

    private final ResidentOtpCodeRepository codes;
    private final ResidentOtpAttempts attempts;
    private final ResidentLoginRepository logins;
    private final ResidentRepository residents;
    private final WhatsAppService whatsApp;
    private final WhatsAppProvider provider;
    private final com.hostelmanagement.security.LoginRateLimiter rateLimiter;
    private final org.springframework.jdbc.core.JdbcTemplate jdbc;
    private final AppProperties props;
    private final AppClock clock;
    private final Environment environment;

    /** What the caller gets back from a challenge. {@code devCode} is only ever populated outside production. */
    public record Challenge(String challengeId, long expiresInSeconds, long resendAfterSeconds, String devCode) {
    }

    /** A resident a verified code could belong to, offered when one number matches more than one. */
    public record Candidate(Long residentId, String residentName, String hostelName) {
    }

    /**
     * Outcome of checking a code: the residents it may sign in, and — only when there is a choice to make —
     * a single-use token proving the code was correct.
     */
    public record Verified(List<Candidate> candidates, String selectionToken) {
    }

    @Transactional
    public Challenge request(String rawMobile, String clientIp) {
        rateLimiter.check("otp:" + clientIp, REQUESTS_PER_MINUTE_PER_IP);
        String mobile = normalize(rawMobile);
        Instant now = clock.now();

        // Resend interval and hourly cap are counted in the database, not in the in-memory limiter, so
        // they survive a restart and hold across instances.
        codes.findFirstByMobileNormalizedOrderByCreatedAtDesc(mobile).ifPresent(last -> {
            Duration since = Duration.between(last.getCreatedAt(), now);
            if (since.compareTo(RESEND_INTERVAL) < 0) {
                throw new ApiException(org.springframework.http.HttpStatus.TOO_MANY_REQUESTS, "OTP_TOO_SOON",
                        "Please wait " + (RESEND_INTERVAL.toSeconds() - since.toSeconds())
                                + " seconds before asking for another code.");
            }
        });
        if (codes.countByMobileNormalizedAndCreatedAtAfter(mobile, now.minus(Duration.ofHours(1))) >= MAX_PER_HOUR) {
            throw new ApiException(org.springframework.http.HttpStatus.TOO_MANY_REQUESTS, "OTP_LIMIT",
                    "Too many codes requested for this number. Please try again later.");
        }

        // Any outstanding challenge for this number stops working the moment a new one is issued.
        codes.consumeOutstanding(mobile, now);

        List<Candidate> candidates = candidates(mobile);
        String code = TokenHashing.numericCode(CODE_DIGITS);
        String challengeId = UUID.randomUUID().toString();

        ResidentOtpCode row = new ResidentOtpCode();
        row.setChallengeId(challengeId);
        // Null resident marks a decoy: the number belongs to nobody, but the caller cannot tell.
        row.setResidentId(candidates.isEmpty() ? null : candidates.get(0).residentId());
        row.setMobileNormalized(mobile);
        row.setCodeHash(hash(challengeId, code));
        row.setExpiresAt(now.plus(CODE_TTL));
        row.setCreatedIp(clientIp);
        codes.save(row);

        // A made-up number has no phone behind it: show the code instead of asking the provider to send it.
        boolean testNumber = !candidates.isEmpty() && testCodeFor(mobile);
        if (testNumber) {
            log.debug("Resident sign-in code for a test number is shown on screen, not sent");
        } else if (!candidates.isEmpty()) {
            deliver(mobile, code);
        } else {
            log.debug("Resident sign-in code requested for a number with no portal access");
        }
        return new Challenge(challengeId, CODE_TTL.toSeconds(), RESEND_INTERVAL.toSeconds(),
                testNumber ? code : devCode(code, candidates.isEmpty()));
    }

    /**
     * Checks a code and returns every resident it could sign in — one in the ordinary case, more when the
     * same number is used by residents of different owner accounts. Throws the same generic error for every
     * kind of failure.
     */
    /**
     * Note that every rejection here leaves by throwing, which unwinds the caller's transaction. All the
     * state that must outlive a rejection — the attempt counter, the lockout — is therefore written
     * through {@link ResidentOtpAttempts}, which commits separately. Without that, the cap on guesses
     * would roll back with the request and a six-digit code could be brute-forced within its lifetime.
     */
    @Transactional(readOnly = true)
    public Verified verify(String challengeId, String code, String clientIp) {
        rateLimiter.check("otpv:" + clientIp, REQUESTS_PER_MINUTE_PER_IP);
        Instant now = clock.now();
        ResidentOtpCode row = codes.findByChallengeId(challengeId).orElse(null);
        if (row == null) {
            // Still spend the time an HMAC would take, so a bad challenge id is not faster than a bad code.
            hash(challengeId, code);
            throw invalidCode();
        }
        if (row.getConsumedAt() != null || row.getExpiresAt().isBefore(now)
                || row.getAttempts() >= MAX_VERIFY_ATTEMPTS) {
            throw invalidCode();
        }
        if (!TokenHashing.matches(row.getCodeHash(), hash(challengeId, code))) {
            attempts.recordFailure(challengeId, MAX_VERIFY_ATTEMPTS, now);
            throw invalidCode();
        }

        List<Candidate> out = row.isDecoy() ? List.of() : candidates(row.getMobileNormalized());
        if (out.isEmpty()) {
            // A decoy, or a login withdrawn since the code was sent. Burn the challenge either way.
            attempts.markVerified(challengeId, now, null);
            throw invalidCode();
        }
        // A selection token is minted only here, after the code has been proved correct, and only when
        // there is actually a choice to make.
        String selectionToken = out.size() > 1 ? TokenHashing.newToken() : null;
        attempts.markVerified(challengeId, now,
                selectionToken == null ? null : TokenHashing.sha256(selectionToken));
        attempts.clearLock(row.getMobileNormalized());
        return new Verified(out, selectionToken);
    }

    /**
     * Re-checks a selection token and returns the residents it may still choose between. The window is
     * deliberately short: it only has to cover the moment between seeing the list and tapping a name.
     */
    @Transactional(readOnly = true)
    public List<Candidate> candidatesForSelection(String challengeId, String selectionToken) {
        if (selectionToken == null || selectionToken.isBlank()) {
            throw expiredSelection();
        }
        ResidentOtpCode row = codes.findByChallengeId(challengeId).orElseThrow(this::expiredSelection);
        if (row.getVerifiedAt() == null || row.getSelectionHash() == null
                || !TokenHashing.matches(row.getSelectionHash(), TokenHashing.sha256(selectionToken))
                || row.getVerifiedAt().plus(SELECTION_WINDOW).isBefore(clock.now())) {
            throw expiredSelection();
        }
        return candidates(row.getMobileNormalized());
    }

    private ApiException expiredSelection() {
        return ApiException.unauthorized("That took too long. Please sign in again.");
    }

    /**
     * Residents a number can sign in as, most-relevant first: a live stay sorts ahead of a finished one, so
     * a re-admitted resident resolves to their current record without being asked to choose.
     *
     * <p>One query rather than a repository call per candidate — this runs on an unauthenticated path, so it
     * must not become a way to make the server do work.
     */
    private List<Candidate> candidates(String mobile) {
        return jdbc.query("""
                SELECT r.id, r.full_name, h.name AS hostel_name
                  FROM resident_logins l
                  JOIN residents r ON r.id = l.resident_id
                  JOIN owners   o ON o.id = r.owner_id
                  JOIN hostels  h ON h.id = r.hostel_id
                 WHERE l.mobile_normalized = ?
                   AND l.access_enabled = TRUE
                   AND (l.access_expires_on IS NULL OR l.access_expires_on >= ?)
                   AND o.status = 'ACTIVE'
                   AND h.deleted_at IS NULL
                   AND r.status <> 'INACTIVE'
                 ORDER BY (r.status = 'ACTIVE') DESC, r.id
                """, (rs, n) -> new Candidate(rs.getLong("id"), rs.getString("full_name"),
                rs.getString("hostel_name")), mobile, java.sql.Date.valueOf(clock.today()));
    }

    private void deliver(String mobile, String code) {
        logins.findByMobileNormalizedAndAccessEnabledTrue(mobile).stream().findFirst().ifPresent(login ->
                residents.findById(login.getResidentId()).ifPresent(r ->
                        whatsApp.sendOtp(login.getOwnerId(), r.getHostelId(), r.getMobile(), code,
                                (int) CODE_TTL.toMinutes())));
    }



    private String hash(String challengeId, String code) {
        return TokenHashing.hmac(props.security().otpPepper(), challengeId + ":" + code);
    }

    private ApiException invalidCode() {
        return ApiException.badRequest("That code is incorrect or has expired. Please request a new one.");
    }

    public String normalize(String rawMobile) {
        if (rawMobile == null || rawMobile.isBlank()) {
            throw ApiException.badRequest("Enter your mobile number");
        }
        return whatsApp.normalizePhone(rawMobile);
    }

    /**
     * True for a number that cannot be a real Indian mobile (those start with 6 to 9), when test codes are
     * switched on. Never under {@code prod}. A real number is only ever sent its code.
     */
    private boolean testCodeFor(String mobile) {
        return props.residentPortal().testCodes()
                && !environment.acceptsProfiles(Profiles.of("prod"))
                && mobile.matches("91[0-5]\\d{9}");
    }

    /**
     * Returns the code itself when messages are only simulated, so the portal can be used in development
     * where nothing is actually delivered. Never outside a simulated provider, and never under {@code prod}.
     */
    private String devCode(String code, boolean decoy) {
        boolean prod = environment.acceptsProfiles(Profiles.of("prod"));
        return !prod && provider.isSimulated() && !decoy ? code : null;
    }
}
