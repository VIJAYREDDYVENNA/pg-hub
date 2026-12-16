package com.hostelmanagement.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.constraints.Size;

/**
 * How the mobile app differs from the browser at sign-in.
 *
 * <p>A browser keeps the refresh token in an HttpOnly cookie that no script can read. A phone has no such
 * cookie jar to rely on, so the app asks for the token in the response body and keeps it in the device's
 * secure storage. The one rule that protects the browser: a token that arrived in a cookie is never
 * echoed in a body, whatever headers the request carries.
 */
public final class MobileClient {

    public static final String HEADER = "X-Client";

    private MobileClient() {
    }

    public static boolean isMobile(HttpServletRequest request) {
        return "mobile".equalsIgnoreCase(request.getHeader(HEADER));
    }

    /** Optional body of refresh, session and logout. */
    public record TokenRequest(@Size(max = 500) String refreshToken) {
    }

    /** The token the app sent in the body, or null for a browser. */
    public static String bodyToken(TokenRequest body) {
        return body == null || body.refreshToken() == null || body.refreshToken().isBlank()
                ? null : body.refreshToken();
    }
}
