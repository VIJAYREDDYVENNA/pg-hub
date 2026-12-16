package com.hostelmanagement.config;

import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Set;

/**
 * Fails start-up when no deployment profile was chosen. The previous default silently fell back to the development
 * profile, which seeds demo data and a well-known administrator password.
 */
@Component
public class ProfileGuard {

    private static final Set<String> KNOWN = Set.of("dev", "prod", "test");
    private static final Set<String> DEFAULT_PASSWORDS =
            Set.of("Admin@12345", "Owner@123", "Manager@123", "root", "password", "admin", "changeme");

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
        if (isProd() && env.getProperty("app.resident-portal.test-codes", Boolean.class, false)) {
            throw new IllegalStateException("app.resident-portal.test-codes must not be enabled under the prod "
                    + "profile: it shows one-time codes on the sign-in screen.");
        }
        if (isProd()) {
            verifyProduction();
        }
    }

    /** Refuses every development stand-in under prod, naming all of them at once (settings, never values). */
    private void verifyProduction() {
        List<String> problems = new ArrayList<>();
        if (env.acceptsProfiles(Profiles.of("dev", "test"))) {
            problems.add("SPRING_PROFILES_ACTIVE must be prod alone");
        }
        if (!"META".equalsIgnoreCase(value("app.whatsapp.mode"))) {
            problems.add("WHATSAPP_MODE must be META (mock mode sends nothing)");
        }
        if ("mock".equalsIgnoreCase(value("app.payment.provider")) || value("app.payment.provider").isBlank()) {
            problems.add("PAYMENT_PROVIDER must not be mock");
        }
        if (isLocal(value("app.frontend-base-url"))) {
            problems.add("FRONTEND_BASE_URL must be the public address, not localhost");
        }
        if (isLocal(value("app.cors.allowed-origins"))) {
            problems.add("CORS_ALLOWED_ORIGINS must not contain localhost");
        }
        if (DEFAULT_PASSWORDS.contains(value("app.super-admin.password"))) {
            problems.add("SUPER_ADMIN_PASSWORD is a published development password");
        }
        if (DEFAULT_PASSWORDS.contains(value("spring.datasource.password"))) {
            problems.add("DB_PASSWORD is a default password");
        }
        if (value("app.security.data-key").isBlank()) {
            problems.add("DATA_ENCRYPTION_KEY is missing");
        }
        if (!problems.isEmpty()) {
            throw new IllegalStateException("Refusing to start under the prod profile: " + String.join("; ", problems));
        }
    }

    private String value(String key) {
        return env.getProperty(key, "").trim();
    }

    private static boolean isLocal(String url) {
        return url.isBlank() || url.contains("localhost") || url.contains("127.0.0.1");
    }

    private boolean isProd() {
        return Arrays.asList(env.getActiveProfiles()).contains("prod");
    }
}
