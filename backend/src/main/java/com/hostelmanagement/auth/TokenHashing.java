package com.hostelmanagement.auth;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;

/** Hashing and generation of the opaque secrets this application stores (refresh tokens, reset links, OTPs). */
public final class TokenHashing {

    private static final SecureRandom RANDOM = new SecureRandom();

    /** How soon after a rotation the old refresh token may reappear without being treated as stolen. */
    public static final java.time.Duration ROTATION_GRACE = java.time.Duration.ofSeconds(10);

    private TokenHashing() {
    }

    public static String newToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    /**
     * Only safe for values with enough entropy to make a dictionary attack pointless, i.e. the 256-bit tokens
     * from {@link #newToken()}. Short secrets such as a one-time code must use {@link #hmac} instead.
     */
    public static String sha256(String value) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /**
     * Keyed hash for low-entropy secrets. A 6-digit one-time code has a keyspace of a million, so a plain digest
     * of it is reversible from a database dump; the key (pepper) is held outside the database, which is what makes
     * the stored value useless on its own.
     */
    public static String hmac(String pepper, String value) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(pepper.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException | java.security.InvalidKeyException e) {
            throw new IllegalStateException(e);
        }
    }

    /** A zero-padded random numeric code, e.g. {@code numericCode(6)} can return "004217". */
    public static String numericCode(int digits) {
        int bound = (int) Math.pow(10, digits);
        return String.format("%0" + digits + "d", RANDOM.nextInt(bound));
    }

    /** Length-independent comparison, so a stored hash cannot be probed a character at a time. */
    public static boolean matches(String a, String b) {
        return a != null && b != null
                && MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8));
    }
}
