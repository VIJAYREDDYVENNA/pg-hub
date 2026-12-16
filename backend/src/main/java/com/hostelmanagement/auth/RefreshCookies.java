package com.hostelmanagement.auth;

import com.hostelmanagement.config.AppProperties;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

import java.time.Duration;

/**
 * The two refresh cookies, defined once.
 *
 * <p>Staff and residents sign in through the same page, so the endpoint that handles it has to be able
 * to set either cookie. Keeping the names, paths and flags here means the shared sign-in and each
 * portal's own endpoints cannot drift apart on something as easy to get subtly wrong as a cookie path.
 *
 * <p>The paths matter: each cookie is scoped to the endpoints that rotate it, so an ordinary API call
 * never carries it, and a browser that has visited both portals cannot confuse one for the other.
 */
@Component
@RequiredArgsConstructor
public class RefreshCookies {

    public static final String STAFF = "hms_refresh";
    public static final String RESIDENT = "hms_resident_refresh";

    private static final String STAFF_PATH = "/api/auth";
    private static final String RESIDENT_PATH = "/api/resident/auth";

    private final AppProperties props;

    public ResponseCookie staff(String value) {
        return build(STAFF, STAFF_PATH, value, Duration.ofDays(props.security().refreshTokenDays()));
    }

    public ResponseCookie resident(String value) {
        return build(RESIDENT, RESIDENT_PATH, value,
                Duration.ofDays(props.security().residentRefreshTokenDays()));
    }

    public ResponseCookie clearStaff() {
        return build(STAFF, STAFF_PATH, "", Duration.ZERO);
    }

    public ResponseCookie clearResident() {
        return build(RESIDENT, RESIDENT_PATH, "", Duration.ZERO);
    }

    private ResponseCookie build(String name, String path, String value, Duration maxAge) {
        return ResponseCookie.from(name, value)
                .httpOnly(true)
                .secure(props.security().refreshCookieSecure())
                .sameSite("Strict")
                .path(path)
                .maxAge(maxAge)
                .build();
    }
}
