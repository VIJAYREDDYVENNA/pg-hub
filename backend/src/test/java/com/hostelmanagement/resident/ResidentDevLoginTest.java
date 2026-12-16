package com.hostelmanagement.resident;

import com.hostelmanagement.config.ProfileGuard;
import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * The development sign-in bypasses the one-time code, so what matters is that it cannot be reached unless
 * it has been deliberately switched on, and never under {@code prod}.
 *
 * <p>The {@code test} profile leaves {@code app.resident-portal.dev-login} at its default of false, which is
 * why these tests expect 404 — the default being "off" is itself the thing worth pinning.
 */
class ResidentDevLoginTest extends PaymentIntegrationTestBase {

    @Test
    @DisplayName("the endpoints do not exist unless the switch is on")
    void offByDefault() throws Exception {
        enablePortal(t.residentId(), "9844400011");

        assertEquals(404, mvc.perform(get("/api/resident/auth/dev/residents").with(freshIp()))
                .andReturn().getResponse().getStatus());
        assertEquals(404, mvc.perform(post("/api/resident/auth/dev/sign-in").with(freshIp())
                .contentType("application/json")
                .content(json.writeValueAsString(Map.of("residentId", t.residentId()))))
                .andReturn().getResponse().getStatus(),
                "a resident must not be signable-in without a code by default");
    }

    @Test
    @DisplayName("being switched off is reported as missing, not forbidden")
    void offLooksLikeItDoesNotExist() throws Exception {
        // 403 would confirm the endpoint is there and merely blocked; 404 says nothing.
        var response = mvc.perform(get("/api/resident/auth/dev/residents").with(freshIp()))
                .andReturn().getResponse();
        assertEquals(404, response.getStatus());
        assertTrue(response.getContentAsString().isEmpty()
                        || !response.getContentAsString().contains("dev-login"),
                "the response must not name the setting that would enable it");
    }

    @Test
    @DisplayName("the application refuses to start with the development sign-in on under prod")
    void prodStartupIsRefused() {
        ProfileGuard guard = guardFor("prod", true);
        IllegalStateException e = assertThrows(IllegalStateException.class,
                () -> ReflectionTestUtils.invokeMethod(guard, "verify"));
        assertTrue(e.getMessage().contains("dev-login"), e.getMessage());
    }

    @Test
    @DisplayName("prod starts normally when it is off, and dev starts with it on")
    void otherCombinationsStart() {
        assertDoesNotThrow(() -> ReflectionTestUtils.invokeMethod(guardFor("prod", false), "verify"));
        assertDoesNotThrow(() -> ReflectionTestUtils.invokeMethod(guardFor("dev", true), "verify"));
    }

    private ProfileGuard guardFor(String profile, boolean devLogin) {
        MockEnvironment env = new MockEnvironment();
        env.setActiveProfiles(profile);
        return new ProfileGuard(com.hostelmanagement.config.ProfileGuardTest.productionReady(env), devLogin);
    }
}
