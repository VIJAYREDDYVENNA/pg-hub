package com.hostelmanagement.config;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

public class ProfileGuardTest {

    /** The settings a real production deployment has. The values are made up. */
    public static MockEnvironment productionReady(MockEnvironment env) {
        return env.withProperty("app.whatsapp.mode", "META")
                .withProperty("app.payment.provider", "razorpay")
                .withProperty("app.frontend-base-url", "https://app.example.com")
                .withProperty("app.cors.allowed-origins", "https://app.example.com")
                .withProperty("spring.datasource.password", "a-long-unique-test-value")
                .withProperty("app.security.data-key", "a-test-data-key");
    }

    private static ProfileGuard guard(String... profiles) {
        MockEnvironment env = new MockEnvironment();
        env.setActiveProfiles(profiles);
        return new ProfileGuard(productionReady(env), false);
    }

    @Test
    void prod_isRefused_withDevelopmentStandIns() {
        MockEnvironment env = productionReady(new MockEnvironment());
        env.setActiveProfiles("prod");
        env.withProperty("app.whatsapp.mode", "MOCK").withProperty("app.payment.provider", "mock")
                .withProperty("app.frontend-base-url", "http://localhost:3000")
                .withProperty("app.super-admin.password", "Admin@12345")
                .withProperty("app.security.data-key", "");
        String message = assertThrows(IllegalStateException.class,
                () -> new ProfileGuard(env, false).verify()).getMessage();
        for (String setting : new String[] {"WHATSAPP_MODE", "PAYMENT_PROVIDER", "FRONTEND_BASE_URL",
                "SUPER_ADMIN_PASSWORD", "DATA_ENCRYPTION_KEY"}) {
            assertTrue(message.contains(setting), message);
        }
    }

    @Test
    void startup_isRefused_whenNoProfileWasChosen() {
        IllegalStateException e = assertThrows(IllegalStateException.class, () -> guard().verify());
        assertTrue(e.getMessage().contains("SPRING_PROFILES_ACTIVE"), e.getMessage());
    }

    @Test
    void startup_isRefused_forUnknownProfiles() {
        assertThrows(IllegalStateException.class, () -> guard("staging").verify());
    }

    @Test
    void knownProfiles_areAccepted() {
        assertDoesNotThrow(() -> guard("dev").verify());
        assertDoesNotThrow(() -> guard("prod").verify());
        assertDoesNotThrow(() -> guard("test").verify());
    }
}
