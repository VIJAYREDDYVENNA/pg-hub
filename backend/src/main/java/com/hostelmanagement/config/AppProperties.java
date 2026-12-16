package com.hostelmanagement.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.math.BigDecimal;
import java.util.List;

@ConfigurationProperties(prefix = "app")
public record AppProperties(
        @DefaultValue("Asia/Kolkata") String timeZone,
        @DefaultValue Cors cors,
        @DefaultValue Security security,
        @DefaultValue("http://localhost:3000") String frontendBaseUrl,
        @DefaultValue("./data/uploads") String uploadDir,
        @DefaultValue Seed seed,
        @DefaultValue SuperAdmin superAdmin,
        @DefaultValue WhatsApp whatsapp,
        @DefaultValue Payment payment,
        @DefaultValue Notifications notifications,
        @DefaultValue Mail mail,
        @DefaultValue Reminders reminders,
        @DefaultValue ResidentPortal residentPortal) {

    /**
     * Resident app settings.
     *
     * <p>{@code devLogin} opens an endpoint that signs in as a chosen resident without a one-time code, so the
     * app can be exercised before a WhatsApp authentication template exists. It still requires that a manager
     * or owner has granted that resident access, so the real onboarding path is what gets tested; only the
     * delivery of the code is skipped. It is off unless switched on, lists resident names and numbers, and
     * {@link ProfileGuard} refuses to start the application if it is ever enabled under {@code prod}.
     *
     * <p>{@code testCodes} is for trying the app with made-up residents: for a number that cannot be a real Indian
     * mobile (it starts with 0 to 5) nothing is sent and the code is shown on the sign-in screen. Never under
     * {@code prod}.
     */
    public record ResidentPortal(@DefaultValue("false") boolean devLogin, @DefaultValue("false") boolean testCodes) {
    }

    /**
     * Automated rent reminders. Each owner must also switch them on in Settings. After the due date a reminder repeats every
     * {@code overdueIntervalDays} days, at most {@code overdueMax} times.
     */
    public record Reminders(@DefaultValue("true") boolean enabled, @DefaultValue("3") int overdueIntervalDays,
                            @DefaultValue("4") int overdueMax) {
    }

    /**
     * Outgoing e-mail (password reset). {@code mode} LOG writes the e-mail to the log instead of sending it (development
     * only); SMTP sends through any standard SMTP server. Nothing is provider specific: host, port, TLS and credentials
     * are all settings.
     */
    public record Mail(@DefaultValue("LOG") String mode, String host, @DefaultValue("587") int port, String username,
                       String password, String from, @DefaultValue("HostelHub") String fromName,
                       @DefaultValue("STARTTLS") String tls, @DefaultValue("true") boolean auth,
                       @DefaultValue("10000") int timeoutMs) {
    }

    /** Notification housekeeping. Notifications are deleted once they are {@code retentionDays} old, read or not. */
    public record Notifications(@DefaultValue("30") int retentionDays, @DefaultValue("5000") int deleteBatchSize) {
    }

    public record Cors(@DefaultValue("http://localhost:3000") List<String> allowedOrigins) {
    }

    public record Security(String jwtSecret,
                           @DefaultValue("30") int accessTokenMinutes,
                           @DefaultValue("7") int refreshTokenDays,
                           @DefaultValue("false") boolean refreshCookieSecure,
                           @DefaultValue("10") int loginRateLimitPerMinute,
                           /** Base64 of 32 random bytes; encrypts bank account numbers at rest. Optional in dev, required in prod to store them. */
                           String dataKey,
                           /**
                            * Peppers the HMAC of resident one-time codes. A 6-digit code has a 10^6 keyspace, so a
                            * bare digest of it is reversible from a database dump; the pepper lives outside the
                            * database. Falls back to the JWT secret when unset, which is safe but means rotating
                            * one rotates the other.
                            */
                           String residentOtpPepper,
                           @DefaultValue("30") int residentAccessTokenMinutes,
                           @DefaultValue("30") int residentRefreshTokenDays,
                           /** Every start ends all sessions, so open pages go back to sign-in. */
                           @DefaultValue("false") boolean signOutOnRestart) {

        /** The configured OTP pepper, or the JWT secret when none is set. */
        public String otpPepper() {
            return residentOtpPepper == null || residentOtpPepper.isBlank() ? jwtSecret : residentOtpPepper;
        }
    }

    public record Seed(@DefaultValue("false") boolean enabled) {
    }

    /** Bootstrap platform administrator, created on start-up when no SUPER_ADMIN exists yet. */
    public record SuperAdmin(String email, String password, @DefaultValue("Platform Administrator") String fullName) {
    }

    public record WhatsApp(@DefaultValue("MOCK") String mode,
                           @DefaultValue("v27.0") String apiVersion,
                           String phoneNumberId,
                           String accessToken,
                           String appSecret,
                           String webhookVerifyToken,
                           @DefaultValue("91") String defaultCountryCode,
                           @DefaultValue("3") int maxAttempts,
                           String templateName,
                           String otpTemplateName,
                           @DefaultValue("en") String templateLanguage) {

        public boolean isMock() {
            return !"META".equalsIgnoreCase(mode);
        }
    }

    /**
     * Online payment collection. {@code provider} selects the gateway adapter (see PaymentGatewayConfig);
     * only the settings of the selected provider are used.
     */
    public record Payment(@DefaultValue("mock") String provider,
                          @DefaultValue("INR") String currency,
                          @DefaultValue("100") BigDecimal minPartialAmount,
                          @DefaultValue("7") int linkExpiryDays,
                          @DefaultValue Razorpay razorpay) {

        public record Razorpay(String keyId, String keySecret, String webhookSecret,
                               @DefaultValue("https://api.razorpay.com/v1") String baseUrl) {
        }
    }
}
