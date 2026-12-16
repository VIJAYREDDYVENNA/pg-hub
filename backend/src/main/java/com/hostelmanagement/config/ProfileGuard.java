package com.hostelmanagement.config;

import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.Set;

/**
 * Fails start-up when no deployment profile was chosen. The previous default silently fell back to the development
 * profile, which seeds demo data and a well-known administrator password.
 */
@Component
public class ProfileGuard {

    private static final Set<String> KNOWN = Set.of("dev", "prod", "test");

    private final Environment env;
    private final boolean residentDevLogin;

    // The flag is taken on its own rather than the whole AppProperties: this class only needs to know
    // whether an unsafe switch is on, and binding one value keeps it testable without building the
    // entire configuration record.
    public ProfileGuard(Environment env,
                        @Value("${app.resident-portal.dev-login:false}") boolean residentDevLogin) {
        this.env = env;
        this.residentDevLogin = residentDevLogin;
    }

    @PostConstruct
    void verify() {
        boolean known = Arrays.stream(env.getActiveProfiles()).anyMatch(KNOWN::contains);
        if (!known) {
            throw new IllegalStateException("No deployment profile is active. Set SPRING_PROFILES_ACTIVE=dev for local "
                    + "development or SPRING_PROFILES_ACTIVE=prod for production (backend/.env or the environment).");
        }
        // Signing in as any resident without a code is a development convenience and nothing else.
        if (isProd() && residentDevLogin) {
            throw new IllegalStateException("app.resident-portal.dev-login must not be enabled under the prod "
                    + "profile: it signs in as any resident without a one-time code.");
        }
    }

    private boolean isProd() {
        return Arrays.asList(env.getActiveProfiles()).contains("prod");
    }
}
