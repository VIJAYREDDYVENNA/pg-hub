package com.hostelmanagement.resident.portal;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;

/**
 * Records failed sign-in attempts in a transaction of its own.
 *
 * <p>This exists because every rejected code leaves by throwing, and the throw unwinds whatever
 * transaction the caller started — taking the attempt counter and the lockout with it. Marking the OTP
 * service {@code noRollbackFor} is not enough: it joins the caller's transaction, so the caller's
 * rollback rules win. Committing separately means the count survives however the request ends, which is
 * the whole point of capping attempts on a six-digit code.
 */
@Component
@RequiredArgsConstructor
public class ResidentOtpAttempts {

    private static final Duration LOCK_DURATION = Duration.ofMinutes(15);

    private final ResidentOtpCodeRepository codes;
    private final ResidentLoginRepository logins;

    /** Counts one wrong guess. Returns true once the challenge is spent. */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public boolean recordFailure(String challengeId, int maxAttempts, Instant now) {
        ResidentOtpCode row = codes.findByChallengeId(challengeId).orElse(null);
        if (row == null) {
            return false;
        }
        row.setAttempts(row.getAttempts() + 1);
        boolean exhausted = row.getAttempts() >= maxAttempts;
        if (exhausted) {
            row.setConsumedAt(now);
            lockOut(row.getMobileNormalized(), now);
        }
        codes.save(row);
        return exhausted;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void markVerified(String challengeId, Instant now, String selectionHash) {
        codes.findByChallengeId(challengeId).ifPresent(row -> {
            row.setConsumedAt(now);
            row.setVerifiedAt(now);
            row.setSelectionHash(selectionHash);
            codes.save(row);
        });
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void clearLock(String mobileNormalized) {
        for (ResidentLogin login : logins.findByMobileNormalized(mobileNormalized)) {
            if (login.getFailedAttempts() > 0 || login.getLockedUntil() != null) {
                login.setFailedAttempts(0);
                login.setLockedUntil(null);
                logins.save(login);
            }
        }
    }

    private void lockOut(String mobileNormalized, Instant now) {
        for (ResidentLogin login : logins.findByMobileNormalized(mobileNormalized)) {
            login.setFailedAttempts(login.getFailedAttempts() + 1);
            login.setLockedUntil(now.plus(LOCK_DURATION));
            logins.save(login);
        }
    }
}
