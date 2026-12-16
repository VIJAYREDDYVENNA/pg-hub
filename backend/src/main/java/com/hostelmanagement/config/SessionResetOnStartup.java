package com.hostelmanagement.config;

import com.hostelmanagement.auth.RefreshTokenRepository;
import com.hostelmanagement.common.AppClock;
import com.hostelmanagement.resident.portal.ResidentRefreshTokenRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

/**
 * Ends every staff and resident session when the application starts, if {@code app.security.sign-out-on-restart}
 * is on. Sessions are expired, not revoked: a revoked token presented again is treated as stolen and would take
 * the user's newer sessions with it.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SessionResetOnStartup implements ApplicationRunner {

    private final AppProperties props;
    private final RefreshTokenRepository staffTokens;
    private final ResidentRefreshTokenRepository residentTokens;
    private final AppClock clock;

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (!props.security().signOutOnRestart()) {
            return;
        }
        // Each portal is compared against the clock its sessions were issued with
        int ended = staffTokens.expireAll(Instant.now()) + residentTokens.expireAll(clock.now());
        log.info("Ended {} session(s) from before this start", ended);
    }
}
