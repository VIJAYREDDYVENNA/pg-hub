package com.hostelmanagement.auth;

import com.hostelmanagement.common.AppClock;
import com.hostelmanagement.resident.portal.ResidentRefreshTokenRepository;
import com.hostelmanagement.support.PaymentIntegrationTestBase;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** The open page asks whether its session still exists; a restart or sign-out must make the answer "no". */
class SessionEndTest extends PaymentIntegrationTestBase {

    @Autowired
    private RefreshTokenRepository staffTokens;
    @Autowired
    private ResidentRefreshTokenRepository residentTokens;
    @Autowired
    private TransactionTemplate tx;
    @Autowired
    private AppClock clock;

    private int check(String path, Cookie cookie) throws Exception {
        var request = get(path);
        if (cookie != null) {
            request.cookie(cookie);
        }
        return mvc.perform(request).andReturn().getResponse().getStatus();
    }

    private Cookie residentSignIn(String mobile) throws Exception {
        long bed = bed(room(t.hostelId(), floor(building(t.hostelId())), "601"), "A");
        admit(t.residentId(), t.hostelId(), bed, null);
        enablePortal(t.residentId(), mobile);
        sendAsResident(put("/api/resident/password"), t.residentId(), Map.of("newPassword", "Hostel@2026"));
        MvcResult result = mvc.perform(post("/api/auth/sign-in").with(freshIp()).contentType("application/json")
                .content(json.writeValueAsString(Map.of("identifier", mobile, "password", "Hostel@2026")))).andReturn();
        return result.getResponse().getCookie(RefreshCookies.RESIDENT);
    }

    @Test
    @DisplayName("a live session answers 204 as often as asked, and 401 after a restart expires it")
    void restartEndsSession() throws Exception {
        Cookie cookie = residentSignIn("9866600077");
        assertEquals(204, check("/api/resident/auth/session", cookie));
        assertEquals(204, check("/api/resident/auth/session", cookie), "asking must not rotate the cookie");

        tx.executeWithoutResult(s -> {
            staffTokens.expireAll(Instant.now());
            residentTokens.expireAll(clock.now());
        });

        assertEquals(401, check("/api/resident/auth/session", cookie));
    }

    @Test
    @DisplayName("no cookie, or one nobody issued, is not a session")
    void unknownCookie() throws Exception {
        assertEquals(401, check("/api/auth/session", null));
        assertEquals(401, check("/api/resident/auth/session", null));
        assertEquals(401, check("/api/auth/session", new Cookie(RefreshCookies.STAFF, "made-up")));
    }
}
