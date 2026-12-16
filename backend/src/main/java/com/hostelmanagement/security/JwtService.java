package com.hostelmanagement.security;

import com.hostelmanagement.config.AppProperties;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Date;
import java.util.Optional;

/** Issues and validates short-lived HS256 access tokens for both the staff and the resident portal. */
@Service
public class JwtService {

    private static final String ISSUER = "hostel-management";

    /** Subject types. The claim is written on every new token; an absent claim means a staff token. */
    public static final String STAFF = "STAFF";
    public static final String RESIDENT = "RESIDENT";

    private final SecretKey key;
    private final int accessMinutes;
    private final int residentAccessMinutes;

    public JwtService(AppProperties props) {
        String secret = props.security().jwtSecret();
        if (secret == null || secret.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalStateException("JWT_SECRET must be configured with at least 32 characters");
        }
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.accessMinutes = props.security().accessTokenMinutes();
        this.residentAccessMinutes = props.security().residentAccessTokenMinutes();
    }

    public record IssuedToken(String token, Instant expiresAt) {
    }

    /**
     * {@code subjectId} is a user id for a {@link #STAFF} token and a resident id for a {@link #RESIDENT} one.
     * The two namespaces overlap, so {@code type} must be checked before the id is used for anything.
     */
    public record TokenClaims(String type, Long subjectId, Long ownerId, Instant issuedAt) {

        public boolean isResident() {
            return RESIDENT.equals(type);
        }
    }

    public IssuedToken issueAccessToken(Long userId, Long ownerId) {
        return issue(STAFF, userId, ownerId, accessMinutes);
    }

    public IssuedToken issueResidentAccessToken(Long residentId, Long ownerId) {
        return issue(RESIDENT, residentId, ownerId, residentAccessMinutes);
    }

    private IssuedToken issue(String type, Long subjectId, Long ownerId, int minutes) {
        Instant now = Instant.now();
        Instant exp = now.plus(minutes, ChronoUnit.MINUTES);
        String token = Jwts.builder()
                .issuer(ISSUER)
                .subject(String.valueOf(subjectId))
                .claim("oid", ownerId)
                .claim("typ", type)
                .issuedAt(Date.from(now))
                .expiration(Date.from(exp))
                .signWith(key, Jwts.SIG.HS256)
                .compact();
        return new IssuedToken(token, exp);
    }

    /**
     * Returns empty for anything that is not a well-formed token of a type this version knows about. Failing
     * closed on an unrecognised {@code typ} matters: a token must never fall back to being treated as staff.
     */
    public Optional<TokenClaims> parse(String token) {
        try {
            Claims c = Jwts.parser().verifyWith(key).requireIssuer(ISSUER).build()
                    .parseSignedClaims(token).getPayload();
            // Tokens issued before the resident portal carry no "typ" and are always staff tokens.
            String type = c.get("typ", String.class);
            if (type == null) {
                type = STAFF;
            } else if (!STAFF.equals(type) && !RESIDENT.equals(type)) {
                return Optional.empty();
            }
            return Optional.of(new TokenClaims(type, Long.valueOf(c.getSubject()),
                    c.get("oid", Long.class), c.getIssuedAt().toInstant()));
        } catch (JwtException | IllegalArgumentException e) {
            return Optional.empty();
        }
    }
}
