package com.hostelmanagement.resident.portal;

import com.hostelmanagement.notification.push.ResidentNotificationService;
import com.hostelmanagement.auth.TokenHashing;
import com.hostelmanagement.common.ApiException;
import com.hostelmanagement.common.AppClock;
import com.hostelmanagement.common.audit.AuditService;
import com.hostelmanagement.config.AppProperties;
import com.hostelmanagement.security.JwtService;
import com.hostelmanagement.security.ResidentPrincipal;
import com.hostelmanagement.security.CurrentResident;
import com.hostelmanagement.security.ResidentPrincipalLoader;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedDeque;
import java.util.List;
import java.util.Optional;

/**
 * Issues and rotates resident sessions.
 *
 * <p>Rotation mirrors {@code AuthService.refresh} exactly, including revoking the whole family when a
 * already-rotated token is presented again. The resident tokens live in their own table so that the staff
 * table keeps its foreign key to {@code users} and the password-change path stays untouched.
 */
@Service
@RequiredArgsConstructor
public class ResidentAuthService {

    /**
     * A real bcrypt hash of a value nobody uses. Comparing against it when there is no login to check
     * keeps the time taken by a wrong number indistinguishable from a wrong password.
     */
    private static final String DUMMY_HASH =
            "$2a$12$C6UzMDM.H6dfI/f/IKcEe.3MnOwYQtMMDM.H6dfI/f/IKcEe.3Mn";

    private final ResidentOtpService otpService;
    private final ResidentLoginRepository logins;
    private final ResidentRefreshTokenRepository tokens;
    private final ResidentPrincipalLoader principalLoader;
    private final JwtService jwtService;
    private final org.springframework.security.crypto.password.PasswordEncoder passwordEncoder;
    private final AuditService auditService;
    private final AppProperties props;
    private final AppClock clock;
    private final ResidentNotificationService residentNotifications;

    private static final int MAX_PASSWORD_FAILURES = 5;
    private static final Duration PASSWORD_LOCK = Duration.ofMinutes(15);
    /**
     * Recent wrong passwords per number and client address. Keyed by both, so a guesser is locked out without
     * locking the resident out from anywhere else. In memory, like the rate limiter: one instance only.
     */
    private final Map<String, Deque<Instant>> passwordFailures = new ConcurrentHashMap<>();

    /** Either a session, or the set of residents the caller must choose between plus the token to do so. */
    public record SignInResult(Session session, List<ResidentOtpService.Candidate> choices,
                               String selectionToken) {

        static SignInResult of(Session session) {
            return new SignInResult(session, List.of(), null);
        }

        public boolean needsSelection() {
            return session == null;
        }
    }

    public record Session(String accessToken, Instant expiresAt, ResidentPrincipal resident, String refreshToken) {
    }

    public ResidentOtpService.Challenge requestCode(String mobile, String clientIp) {
        return otpService.request(mobile, clientIp);
    }

    /**
     * Verifies a code. When the number matches residents of more than one owner account (the same person
     * living in two PGs), the candidate list is returned instead of a session and the caller picks one.
     * The list is only ever produced after the code has been verified, so it tells an attacker nothing.
     */
    @Transactional
    public SignInResult verify(String challengeId, String code, String clientIp) {
        ResidentOtpService.Verified verified = otpService.verify(challengeId, code, clientIp);
        List<ResidentOtpService.Candidate> candidates = verified.candidates();
        if (candidates.size() > 1) {
            return new SignInResult(null, candidates, verified.selectionToken());
        }
        return SignInResult.of(startSession(candidates.get(0).residentId()));
    }

    /**
     * Completes a sign-in that needed a choice. The selection token proves the code was verified, and the
     * chosen resident must be one of that challenge's candidates — a caller cannot name an arbitrary id.
     */
    @Transactional
    public SignInResult select(String challengeId, String selectionToken, Long residentId) {
        List<ResidentOtpService.Candidate> candidates =
                otpService.candidatesForSelection(challengeId, selectionToken);
        if (candidates.stream().noneMatch(c -> c.residentId().equals(residentId))) {
            throw ApiException.unauthorized("Session expired. Please sign in again.");
        }
        return SignInResult.of(startSession(residentId));
    }

    /**
     * Signs a resident in with a password they set themselves.
     *
     * <p>Returns empty rather than throwing for every kind of miss — unknown number, no password set,
     * wrong password — so the shared sign-in page can answer identically whether or not the number is
     * one of ours. A password is always compared against something, even when there is no login, so a
     * number nobody uses does not come back faster than one that does.
     */
    @Transactional
    public Optional<Session> signInWithPassword(String rawMobile, String password, String clientIp) {
        String mobile = otpService.normalize(rawMobile);
        Instant now = clock.now();
        String key = mobile + "|" + clientIp;
        if (recentFailures(key, now) >= MAX_PASSWORD_FAILURES) {
            passwordEncoder.matches(password, DUMMY_HASH);
            return Optional.empty();
        }
        List<ResidentLogin> candidates = logins.findByMobileNormalizedAndAccessEnabledTrue(mobile).stream()
                .filter(l -> l.getPasswordHash() != null)
                .filter(l -> l.getLockedUntil() == null || l.getLockedUntil().isBefore(now))
                .toList();
        if (candidates.isEmpty()) {
            passwordEncoder.matches(password, DUMMY_HASH);
            return Optional.empty();
        }
        for (ResidentLogin login : candidates) {
            if (passwordEncoder.matches(password, login.getPasswordHash())) {
                passwordFailures.remove(key);
                return Optional.of(startSession(login.getResidentId()));
            }
        }
        passwordFailures.computeIfAbsent(key, k -> new ConcurrentLinkedDeque<>()).add(now);
        return Optional.empty();
    }

    private int recentFailures(String key, Instant now) {
        if (passwordFailures.size() > 10_000) {
            passwordFailures.values().removeIf(q -> q.isEmpty() || q.peekLast().isBefore(now.minus(PASSWORD_LOCK)));
        }
        Deque<Instant> failures = passwordFailures.get(key);
        if (failures == null) {
            return 0;
        }
        failures.removeIf(at -> at.isBefore(now.minus(PASSWORD_LOCK)));
        return failures.size();
    }

    /**
     * Sets or replaces the signed-in resident's password. The current one is required only when there
     * is one: a resident who signed in with a code is setting their first password.
     */
    @Transactional
    public void setPassword(String currentPassword, String newPassword) {
        ResidentPrincipal me = CurrentResident.get();
        ResidentLogin login = logins.findById(me.residentId())
                .orElseThrow(() -> ApiException.notFound("Resident"));
        if (login.getPasswordHash() != null) {
            if (currentPassword == null || !passwordEncoder.matches(currentPassword, login.getPasswordHash())) {
                throw new ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "WRONG_PASSWORD",
                        "Your current password is incorrect");
            }
            if (passwordEncoder.matches(newPassword, login.getPasswordHash())) {
                throw ApiException.badRequest("Your new password must be different from the current one");
            }
        }
        login.setPasswordHash(passwordEncoder.encode(newPassword));
        login.setPasswordChangedAt(clock.now());
        logins.save(login);
        // Other devices keep working: unlike a staff password reset this is not a response to a
        // compromise, it is a resident choosing a quicker way to sign in.
        auditService.log(me.ownerId(), null, "RESIDENT_PASSWORD_SET", "RESIDENT", me.residentId(), null);
    }

    /** Whether the signed-in resident has a password, so the app can offer "set" or "change". */
    @Transactional(readOnly = true)
    public boolean hasPassword() {
        return logins.findById(CurrentResident.get().residentId())
                .map(l -> l.getPasswordHash() != null).orElse(false);
    }

    @Transactional(noRollbackFor = ApiException.class)
    public Session refresh(String rawRefreshToken) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            throw ApiException.unauthorized("Session expired");
        }
        ResidentRefreshToken stored = tokens.findByTokenHash(TokenHashing.sha256(rawRefreshToken))
                .orElseThrow(() -> ApiException.unauthorized("Session expired"));
        Instant now = clock.now();
        if (stored.getRevokedAt() != null) {
            // Re-use of a rotated token: revoke the whole family for safety (see AuthService for the grace period).
            if (stored.getRevokedAt().isBefore(now.minus(TokenHashing.ROTATION_GRACE))) {
                tokens.revokeAllForResident(stored.getResidentId(), now);
            }
            throw ApiException.unauthorized("Session expired");
        }
        if (stored.getExpiresAt().isBefore(now)) {
            throw ApiException.unauthorized("Session expired");
        }
        stored.setRevokedAt(now);
        return startSession(stored.getResidentId());
    }

    /** Whether the refresh cookie would still be accepted. Read-only: asking neither rotates nor extends it. */
    @Transactional(readOnly = true)
    public boolean isSessionLive(String rawRefreshToken) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            return false;
        }
        return tokens.findByTokenHash(TokenHashing.sha256(rawRefreshToken))
                .filter(t -> t.getRevokedAt() == null && t.getExpiresAt().isAfter(clock.now()))
                .map(t -> principalLoader.load(t.getResidentId(), null).isPresent())
                .orElse(false);
    }

    @Transactional
    public void logout(String rawRefreshToken) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            return;
        }
        tokens.findByTokenHash(TokenHashing.sha256(rawRefreshToken))
                .filter(t -> t.getRevokedAt() == null)
                .ifPresent(t -> t.setRevokedAt(clock.now()));
    }

    /**
     * Opens a session without checking a code, for the development sign-in only.
     *
     * <p>It goes through the same {@code startSession}, so every rule about who may sign in — access
     * enabled, not expired, owner active, plan feature on — still applies. The caller
     * ({@link ResidentDevLoginService}) is what decides this is allowed at all.
     */
    @Transactional
    public Session startDevSession(Long residentId) {
        return startSession(residentId);
    }

    /** Ends every live session of a resident. Used when access is withdrawn or their mobile changes. */
    @Transactional
    public void revokeAllSessions(Long residentId) {
        tokens.revokeAllForResident(residentId, clock.now());
        // A phone whose access was withdrawn must stop receiving this resident's messages
        residentNotifications.removeAllDevices(residentId);
    }

    private Session startSession(Long residentId) {
        // The loader is the single place that decides whether a resident may be signed in at all, so the
        // sign-in path and every later request agree on suspension, expiry and entitlement.
        ResidentPrincipal principal = principalLoader.load(residentId, null)
                .orElseThrow(() -> ApiException.unauthorized(
                        "This account cannot sign in. Please ask your hostel manager."));

        var access = jwtService.issueResidentAccessToken(principal.residentId(), principal.ownerId());
        String raw = TokenHashing.newToken();
        ResidentRefreshToken rt = new ResidentRefreshToken();
        rt.setResidentId(principal.residentId());
        rt.setTokenHash(TokenHashing.sha256(raw));
        rt.setExpiresAt(clock.now().plus(Duration.ofDays(props.security().residentRefreshTokenDays())));
        tokens.save(rt);

        logins.findById(principal.residentId()).ifPresent(l -> {
            l.setLastLoginAt(clock.now());
            logins.save(l);
        });
        return new Session(access.token(), access.expiresAt(), principal, raw);
    }
}
