package com.hostelmanagement.resident.portal;

import com.hostelmanagement.config.AppProperties;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * Sign-in for the resident portal. Public, like the staff sign-in endpoints.
 *
 * <p>The refresh cookie is scoped to this path and named differently from the staff one, so an ordinary
 * portal request to {@code /api/resident/invoices} never carries it, and the two portals cannot be
 * confused for one another in a browser that has visited both.
 */
@Tag(name = "Resident portal sign-in")
@RestController
@RequestMapping("/api/resident/auth")
@RequiredArgsConstructor
public class ResidentAuthController {

    static final String REFRESH_COOKIE = "hms_resident_refresh";

    private final ResidentAuthService authService;
    private final AppProperties props;
    private final ResidentDevLoginService devLogin;

    public record OtpRequest(@NotBlank String mobile) {
    }

    public record VerifyRequest(@NotBlank String challengeId, @NotBlank String code) {
    }

    public record SelectRequest(@NotBlank String challengeId, @NotBlank String selectionToken,
                                @NotNull Long residentId) {
    }

    /** The resident as the portal needs to render them. Mirrors the staff {@code /api/auth/me} shape. */
    public record ResidentMe(Long residentId, String fullName, String mobile, Long hostelId, boolean readOnly,
                             List<String> roles) {
    }

    public record SessionResponse(String accessToken, Instant expiresAt, ResidentMe resident,
                                  List<ProfileChoice> choices, String selectionToken) {
    }

    public record ProfileChoice(Long residentId, String residentName, String hostelName) {
    }

    @Operation(summary = "Send a sign-in code to a mobile number")
    @PostMapping("/otp")
    public ResidentOtpService.Challenge requestCode(@Valid @RequestBody OtpRequest req, HttpServletRequest http) {
        // Always 200 with the same shape, whether or not the number belongs to a resident with access.
        return authService.requestCode(req.mobile(), http.getRemoteAddr());
    }

    @Operation(summary = "Check a sign-in code")
    @PostMapping("/verify")
    public ResponseEntity<SessionResponse> verify(@Valid @RequestBody VerifyRequest req, HttpServletRequest http) {
        return respond(authService.verify(req.challengeId(), req.code(), http.getRemoteAddr()));
    }

    @Operation(summary = "Choose which stay to sign in to, when one number has more than one")
    @PostMapping("/select")
    public ResponseEntity<SessionResponse> select(@Valid @RequestBody SelectRequest req) {
        return respond(authService.select(req.challengeId(), req.selectionToken(), req.residentId()));
    }

    @PostMapping("/refresh")
    public ResponseEntity<SessionResponse> refresh(
            @CookieValue(name = REFRESH_COOKIE, required = false) String token) {
        return withCookie(authService.refresh(token));
    }

    @GetMapping("/session")
    public ResponseEntity<Void> session(@CookieValue(name = REFRESH_COOKIE, required = false) String token) {
        return ResponseEntity.status(authService.isSessionLive(token) ? 204 : 401).build();
    }

    // ------------------------------------------------------------------ development sign-in

    public record DevResident(Long residentId, String fullName, String mobile, String hostelName,
                              String roomNumber, boolean readOnly) {
    }

    public record DevSignInRequest(@NotNull Long residentId) {
    }

    /**
     * Residents who can be signed in as without a code.
     *
     * <p>This exists because a WhatsApp authentication template has to be approved by Meta before codes can
     * actually be delivered, which would otherwise block testing the app entirely. Only residents a manager
     * or owner has already granted access to appear here, so the onboarding path is still exercised — the
     * step being skipped is the delivery of the code, not the supervisor's decision.
     *
     * <p>Answers 404 when the switch is off, so nothing reveals that the endpoint exists.
     */
    @Operation(summary = "Development only: residents who can be signed in as without a code")
    @GetMapping("/dev/residents")
    public List<DevResident> devResidents() {
        return devLogin.residents();
    }

    @Operation(summary = "Development only: sign in as a resident without a code")
    @PostMapping("/dev/sign-in")
    public ResponseEntity<SessionResponse> devSignIn(@Valid @RequestBody DevSignInRequest req) {
        return withCookie(devLogin.signIn(req.residentId()));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(@CookieValue(name = REFRESH_COOKIE, required = false) String token) {
        authService.logout(token);
        return ResponseEntity.noContent()
                .header(HttpHeaders.SET_COOKIE, cookie("", Duration.ZERO).toString())
                .build();
    }

    private ResponseEntity<SessionResponse> respond(ResidentAuthService.SignInResult result) {
        if (result.needsSelection()) {
            List<ProfileChoice> choices = result.choices().stream()
                    .map(c -> new ProfileChoice(c.residentId(), c.residentName(), c.hostelName()))
                    .toList();
            return ResponseEntity.ok(new SessionResponse(null, null, null, choices, result.selectionToken()));
        }
        return withCookie(result.session());
    }

    private ResponseEntity<SessionResponse> withCookie(ResidentAuthService.Session session) {
        var r = session.resident();
        var body = new SessionResponse(session.accessToken(), session.expiresAt(),
                new ResidentMe(r.residentId(), r.fullName(), r.mobile(), r.hostelId(), r.readOnly(),
                        List.of("RESIDENT")),
                List.of(), null);
        ResponseCookie c = cookie(session.refreshToken(),
                Duration.ofDays(props.security().residentRefreshTokenDays()));
        return ResponseEntity.ok().header(HttpHeaders.SET_COOKIE, c.toString()).body(body);
    }

    private ResponseCookie cookie(String value, Duration maxAge) {
        return ResponseCookie.from(REFRESH_COOKIE, value)
                .httpOnly(true)
                .secure(props.security().refreshCookieSecure())
                .sameSite("Strict")
                .path("/api/resident/auth")
                .maxAge(maxAge)
                .build();
    }
}
