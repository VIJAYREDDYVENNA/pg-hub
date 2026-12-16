package com.hostelmanagement.auth;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.hostelmanagement.auth.dto.AuthDtos.MeResponse;
import com.hostelmanagement.common.ApiException;
import com.hostelmanagement.resident.portal.ResidentAuthController.ResidentMe;
import com.hostelmanagement.resident.portal.ResidentAuthService;
import com.hostelmanagement.security.LoginRateLimiter;
import com.hostelmanagement.security.ResidentPrincipal;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.Locale;

/**
 * The one sign-in everybody uses: owners, managers, the platform administrator and residents.
 *
 * <p>Which kind of account is being signed into is worked out from the identifier rather than asked for
 * — staff have an e-mail address, residents a mobile number — so there is a single form and nobody has
 * to know which door is theirs. The {@code portal} in the response tells the browser where to go next.
 *
 * <p>The two kinds of session stay completely separate behind this: a staff sign-in issues a staff
 * token and the staff refresh cookie, a resident sign-in a resident token and the resident cookie. This
 * endpoint only chooses between them; it does not blur them.
 */
@Tag(name = "Sign in")
@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class SignInController {

    public static final String STAFF = "staff";
    public static final String RESIDENT = "resident";

    private final AuthService authService;
    private final ResidentAuthService residentAuthService;
    private final RefreshCookies cookies;
    private final LoginRateLimiter rateLimiter;

    public record SignInRequest(@NotBlank @Size(max = 150) String identifier,
                                @NotBlank @Size(max = 72) String password) {
    }

    /** Exactly one of {@code user} and {@code resident} is set, according to {@code portal}. */
    public record SignInResponse(String accessToken, Instant expiresAt, String portal,
                                 MeResponse user, ResidentMe resident,
                                 @JsonInclude(JsonInclude.Include.NON_NULL) String refreshToken) {
    }

    @Operation(summary = "Sign in with an e-mail address or a mobile number")
    @PostMapping("/sign-in")
    public ResponseEntity<SignInResponse> signIn(@Valid @RequestBody SignInRequest req, HttpServletRequest http) {
        String identifier = req.identifier().trim();
        rateLimiter.check("signin:" + http.getRemoteAddr());
        rateLimiter.check("signin-id:" + accountKey(identifier));

        boolean mobile = MobileClient.isMobile(http);
        return looksLikeEmail(identifier)
                ? staffSession(identifier, req.password(), mobile)
                : residentSession(identifier, req.password(), http.getRemoteAddr(), mobile);
    }

    /** One bucket per account: "+91 98555 00202" and "9855500202" are the same resident. */
    private String accountKey(String identifier) {
        String digits = identifier.replaceAll("\\D", "");
        return looksLikeEmail(identifier) || digits.length() < 10
                ? identifier.toLowerCase(Locale.ROOT)
                : digits.substring(digits.length() - 10);
    }

    /**
     * An e-mail address is the only thing staff sign in with, and a mobile number can never contain an
     * "@", so this split is unambiguous and needs nothing from the caller.
     */
    private static boolean looksLikeEmail(String identifier) {
        return identifier.contains("@");
    }

    private ResponseEntity<SignInResponse> staffSession(String email, String password, boolean mobile) {
        var result = authService.login(email, password);
        var body = new SignInResponse(result.response().accessToken(), result.response().expiresAt(),
                STAFF, result.response().user(), null, mobile ? result.refreshToken() : null);
        if (mobile) {
            return ResponseEntity.ok(body);
        }
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, cookies.staff(result.refreshToken()).toString())
                .body(body);
    }

    private ResponseEntity<SignInResponse> residentSession(String mobile, String password, String clientIp,
                                                           boolean fromApp) {
        ResidentAuthService.Session session = residentAuthService.signInWithPassword(mobile, password, clientIp)
                // Exactly the failure the staff path raises, so the shared form cannot be used to work
                // out which numbers belong to a resident.
                .orElseThrow(AuthService::invalidCredentials);
        ResidentPrincipal r = session.resident();
        var body = new SignInResponse(session.accessToken(), session.expiresAt(), RESIDENT, null,
                new ResidentMe(r.residentId(), r.fullName(), r.mobile(), r.hostelId(), r.readOnly(),
                        List.of("RESIDENT")), fromApp ? session.refreshToken() : null);
        if (fromApp) {
            return ResponseEntity.ok(body);
        }
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, cookies.resident(session.refreshToken()).toString())
                .body(body);
    }
}
