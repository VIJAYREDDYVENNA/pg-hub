package com.hostelmanagement.security;

import com.hostelmanagement.config.AppProperties;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.List;

@Configuration
@EnableMethodSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtAuthFilter jwtAuthFilter;
    private final JsonAuthHandlers jsonAuthHandlers;
    private final AppProperties props;
    private final org.springframework.core.env.Environment environment;

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
                // Stateless bearer-token API: CSRF tokens are not needed. The refresh cookie is
                // HttpOnly + SameSite=Strict and scoped to /api/auth, so cross-site requests cannot use it.
                .csrf(AbstractHttpConfigurer::disable)
                .cors(c -> c.configurationSource(corsConfigurationSource()))
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .headers(h -> h
                        .contentTypeOptions(c -> { })
                        .frameOptions(f -> f.deny())
                        .referrerPolicy(r -> r.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.SAME_ORIGIN)))
                .exceptionHandling(e -> e.authenticationEntryPoint(jsonAuthHandlers).accessDeniedHandler(jsonAuthHandlers))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                        .requestMatchers("/api/auth/sign-in", "/api/auth/login", "/api/auth/refresh", "/api/auth/logout", "/api/auth/session",
                                "/api/auth/forgot-password", "/api/auth/reset-password").permitAll()
                        .requestMatchers("/api/whatsapp/webhook").permitAll()
                        // Resident pay links (capability-token URL) and gateway webhooks (signature-verified)
                        .requestMatchers("/api/public/pay/**", "/api/public/app-return/*", "/api/payments/webhook/*").permitAll()
                        .requestMatchers("/swagger-ui.html", "/swagger-ui/**", "/v3/api-docs/**")
                        .access((authentication, context) -> new AuthorizationDecision(
                                !environment.acceptsProfiles(org.springframework.core.env.Profiles.of("prod"))))
                        .requestMatchers("/actuator/health", "/actuator/info").permitAll()
                        .requestMatchers("/error").permitAll()
                        // Resident portal. Order matters: the sign-in endpoints are public, the rest of the
                        // portal is resident-only, and the final rule then shuts residents out of everything
                        // else. Matching is first-wins, so these must precede anyRequest().
                        .requestMatchers("/api/resident/auth/**").permitAll()
                        .requestMatchers("/api/resident/**").hasRole("RESIDENT")
                        // Staff endpoints are authenticated AND not a resident. Gating on the absence of
                        // ROLE_RESIDENT here, rather than trusting every controller to carry a @PreAuthorize,
                        // is what makes the boundary hold: several endpoints (/api/auth/me, /api/notifications,
                        // /api/files/{id}) are otherwise reachable on authentication alone.
                        .anyRequest().access((authentication, context) -> {
                            var current = authentication.get();
                            // An anonymous token reports isAuthenticated() == true, so it has to be
                            // excluded explicitly or this rule would open every staff endpoint.
                            boolean signedIn = current != null && current.isAuthenticated()
                                    && !(current instanceof AnonymousAuthenticationToken);
                            boolean resident = signedIn && current.getAuthorities().stream()
                                    .anyMatch(a -> "ROLE_RESIDENT".equals(a.getAuthority()));
                            return new AuthorizationDecision(signedIn && !resident);
                        }))
                .addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration cfg = new CorsConfiguration();
        cfg.setAllowedOrigins(props.cors().allowedOrigins());
        cfg.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        cfg.setAllowedHeaders(List.of("Authorization", "Content-Type", "X-Requested-With"));
        cfg.setExposedHeaders(List.of("Content-Disposition"));
        cfg.setAllowCredentials(true);
        cfg.setMaxAge(3600L);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        // The checkout page posts here from the provider's own origin. It carries no credentials and
        // changes nothing; see AppPaymentReturnController.
        CorsConfiguration appReturn = new CorsConfiguration();
        appReturn.setAllowedOriginPatterns(List.of("*"));
        appReturn.setAllowedMethods(List.of("POST"));
        source.registerCorsConfiguration("/api/public/app-return/*", appReturn);
        source.registerCorsConfiguration("/api/**", cfg);
        return source;
    }
}
