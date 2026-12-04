package com.meditrack.config;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;

/**
 * JWT creation/parsing. The signing secret comes from JWT_SECRET env only.
 *
 * Phase 7 fail-fast: the application refuses to start when the secret is
 * still the placeholder default from application.properties, blank, or
 * shorter than 32 characters (JJWT needs at least 256 bits for HS256, and a
 * short or default secret must never sign production tokens unnoticed).
 * Every test class sets its own test secret via @TestPropertySource, so the
 * check passes in tests. Set a real JWT_SECRET (openssl rand -base64 48)
 * on the backend host before deploying — see docs/DEPLOYMENT.md.
 */
@Component
public class JwtUtil {
    private static final Logger log = LoggerFactory.getLogger(JwtUtil.class);
    private static final String PLACEHOLDER_SECRET = "CHANGE_ME_AT_LEAST_32_RANDOM_CHARACTERS";
    private static final int MIN_SECRET_CHARS = 32;

    @Value("${app.jwt.secret}")
    private String secret;

    @Value("${app.jwt.expiration-ms:86400000}")
    private long expirationMs;

    @PostConstruct
    void requireRealSecret() {
        if (secret == null || secret.isBlank() || PLACEHOLDER_SECRET.equals(secret)) {
            log.error("JWT_SECRET is not set: refusing to start with the placeholder default. "
                    + "Set JWT_SECRET to at least 32 random characters (openssl rand -base64 48).");
            throw new IllegalStateException("JWT_SECRET is not configured. Set JWT_SECRET to at least "
                    + "32 random characters before starting the backend.");
        }
        if (secret.length() < MIN_SECRET_CHARS) {
            log.error("JWT_SECRET is only {} characters (minimum {}): refusing to start. "
                    + "Generate a longer secret with: openssl rand -base64 48", secret.length(), MIN_SECRET_CHARS);
            throw new IllegalStateException("JWT_SECRET must be at least 32 characters long.");
        }
    }

    private SecretKey key() {
        return Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
    }

    public String generateToken(String email, String role) {
        Date now = new Date();
        return Jwts.builder()
                .subject(email)
                .claim("role", role)
                .issuedAt(now)
                .expiration(new Date(now.getTime() + expirationMs))
                .signWith(key())
                .compact();
    }

    public String extractEmail(String token) {
        return parse(token).getSubject();
    }

    public boolean isValid(String token, String email) {
        try {
            Claims claims = parse(token);
            return claims.getSubject().equals(email) && claims.getExpiration().after(new Date());
        } catch (Exception e) {
            return false;
        }
    }

    private Claims parse(String token) {
        return Jwts.parser().verifyWith(key()).build().parseSignedClaims(token).getPayload();
    }
}
