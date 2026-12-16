package com.hostelmanagement.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.hostelmanagement.support.PaymentIntegrationTestBase;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** The mobile app holds its refresh token itself; a browser's stays in the cookie. */
class MobileTokenTest extends PaymentIntegrationTestBase {

    private MvcResult call(String path, Object body, boolean mobile, Cookie cookie) throws Exception {
        var request = post(path).with(freshIp()).contentType("application/json");
        if (body != null) {
            request.content(json.writeValueAsString(body));
        }
        if (mobile) {
            request.header(MobileClient.HEADER, "mobile");
        }
        if (cookie != null) {
            request.cookie(cookie);
        }
        return mvc.perform(request).andReturn();
    }

    private JsonNode responseBody(MvcResult result) throws Exception {
        return json.readTree(result.getResponse().getContentAsString());
    }

    private String mobileNumberWithPassword() throws Exception {
        long bed = bed(room(t.hostelId(), floor(building(t.hostelId())), "611"), "A");
        admit(t.residentId(), t.hostelId(), bed, null);
        enablePortal(t.residentId(), "9866600088");
        sendAsResident(put("/api/resident/password"), t.residentId(), Map.of("newPassword", "Hostel@2026"));
        return "9866600088";
    }

    @Test
    @DisplayName("the app signs in, refreshes, checks and signs out with the token in the body")
    void appSession() throws Exception {
        var credentials = Map.of("identifier", mobileNumberWithPassword(), "password", "Hostel@2026");
        MvcResult signIn = call("/api/auth/sign-in", credentials, true, null);
        assertNull(signIn.getResponse().getCookie(RefreshCookies.RESIDENT));
        String first = responseBody(signIn).path("refreshToken").asText();
        assertFalse(first.isBlank());

        MvcResult refresh = call("/api/resident/auth/refresh", Map.of("refreshToken", first), true, null);
        assertEquals(200, refresh.getResponse().getStatus());
        assertNull(refresh.getResponse().getCookie(RefreshCookies.RESIDENT));
        String second = responseBody(refresh).path("refreshToken").asText();
        assertNotEquals(first, second, "rotation applies to the app too");

        var held = Map.of("refreshToken", second);
        assertEquals(204, call("/api/resident/auth/session", held, true, null).getResponse().getStatus());
        call("/api/resident/auth/logout", held, true, null);
        assertEquals(401, call("/api/resident/auth/session", held, true, null).getResponse().getStatus());
    }

    @Test
    @DisplayName("a browser's cookie never turns into a token a script can read")
    void cookieNeverYieldsBodyToken() throws Exception {
        var credentials = Map.of("identifier", mobileNumberWithPassword(), "password", "Hostel@2026");
        MvcResult signIn = call("/api/auth/sign-in", credentials, false, null);
        Cookie cookie = signIn.getResponse().getCookie(RefreshCookies.RESIDENT);
        assertNotNull(cookie);
        assertFalse(responseBody(signIn).has("refreshToken"));

        // Claiming to be the app changes nothing when the token came from the cookie.
        MvcResult refresh = call("/api/resident/auth/refresh", null, true, cookie);
        assertEquals(200, refresh.getResponse().getStatus());
        assertFalse(responseBody(refresh).has("refreshToken"));
        assertNotNull(refresh.getResponse().getCookie(RefreshCookies.RESIDENT));
    }
}
