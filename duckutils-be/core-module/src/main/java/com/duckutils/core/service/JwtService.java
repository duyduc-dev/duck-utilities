package com.duckutils.core.service;

import com.duckutils.core.config.JwtConfig;
import com.duckutils.usermanagement.entities.User;
import com.duckutils.usermanagement.entities.Role;
import io.jsonwebtoken.*;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.io.DecodingException;
import io.jsonwebtoken.security.Keys;
import io.jsonwebtoken.security.WeakKeyException;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import javax.crypto.SecretKey;
import java.util.Date;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;

@Service
@RequiredArgsConstructor
@Slf4j
public class JwtService {

    private final JwtConfig jwtConfig;
    private SecretKey key;

    private static final String TYPE_CLAIM = "type";
    private static final String ACCESS_TYPE = "access";
    private static final String REFRESH_TYPE = "refresh";
    private static final String IMPERSONATED_BY_CLAIM = "impersonatedBy";
    private static final long IMPERSONATION_MILLIS = Duration.ofMinutes(60).toMillis();

    @PostConstruct
    public void init() {
        if (!StringUtils.hasText(jwtConfig.getSecret())) {
            throw new IllegalStateException("JWT_SECRET is not set. Generate one with: openssl rand -base64 32");
        }
        try {
            this.key = Keys.hmacShaKeyFor(Decoders.BASE64.decode(jwtConfig.getSecret()));
        } catch (DecodingException | WeakKeyException e) {
            throw new IllegalStateException(
                    "JWT_SECRET must be Base64 of at least 32 bytes. Generate one with: openssl rand -base64 32", e);
        }
    }

    public String generateAccessToken(User user) {
        Map<String, Object> claims = new HashMap<>();
        claims.put(TYPE_CLAIM, ACCESS_TYPE);
        claims.put("userId", user.getId().toString());
        claims.put("email", user.getEmail());
        claims.put("roles", user.getRoles().stream().map(Role::getName).toList());
        return buildToken(claims, user.getEmail(), jwtConfig.getExpiration());
    }

    /** For an admin signed in as {@code user}: it names the admin, it ends by itself, and it has no refresh token. */
    public String generateImpersonationToken(User user, UUID adminId) {
        Map<String, Object> claims = new HashMap<>();
        claims.put(TYPE_CLAIM, ACCESS_TYPE);
        claims.put("userId", user.getId().toString());
        claims.put("email", user.getEmail());
        claims.put("roles", user.getRoles().stream().map(Role::getName).toList());
        claims.put(IMPERSONATED_BY_CLAIM, adminId.toString());
        return buildToken(claims, user.getEmail(), IMPERSONATION_MILLIS);
    }

    public long getImpersonationExpiration() {
        return IMPERSONATION_MILLIS;
    }

    /** The admin behind this token, or null when it is the user's own. */
    public UUID extractImpersonator(String token) {
        String adminId = extractClaim(token, claims -> claims.get(IMPERSONATED_BY_CLAIM, String.class));
        return adminId == null ? null : UUID.fromString(adminId);
    }

    /** The subject is the user id so the token always fits the refresh_tokens.token column. */
    public String generateRefreshToken(User user) {
        return buildToken(Map.of(TYPE_CLAIM, REFRESH_TYPE), user.getId().toString(), jwtConfig.getRefreshExpiration());
    }

    private String buildToken(Map<String, Object> claims, String subject, long lifetimeMillis) {
        long now = System.currentTimeMillis();
        return Jwts.builder()
                .claims(claims)
                .id(UUID.randomUUID().toString())
                .subject(subject)
                .issuedAt(new Date(now))
                .expiration(new Date(now + lifetimeMillis))
                .signWith(key)
                .compact();
    }

    public boolean isAccessToken(String token) {
        return ACCESS_TYPE.equals(extractClaim(token, claims -> claims.get(TYPE_CLAIM, String.class)));
    }

    public boolean isTokenValid(String token, UserDetails userDetails) {
        String username = extractUsername(token);
        boolean isExpired = extractClaim(token, Claims::getExpiration).before(new Date());
        return username.equals(userDetails.getUsername()) && !isExpired;
    }

    public String extractUsername(String token) {
        return extractClaim(token, Claims::getSubject);
    }

    public <T> T extractClaim(String token, Function<Claims, T> claimsResolver) {
        // reading the claims also checks the signature and the expiry
        Claims claims = Jwts.parser()
                .verifyWith(key)
                .build()
                .parseSignedClaims(token)
                .getPayload();
        return claimsResolver.apply(claims);
    }

    public Date extractExpiration(String token) {
        return extractClaim(token, Claims::getExpiration);
    }

    public UUID extractUserId(String token) {
        String userId = extractClaim(token, claims -> claims.get("userId", String.class));
        return UUID.fromString(userId);
    }

    public long getExpiration() {
        return jwtConfig.getExpiration();
    }

    public Duration getRefreshGrace() {
        return jwtConfig.getRefreshGrace();
    }

    public long getRefreshExpiration() {
        return jwtConfig.getRefreshExpiration();
    }
}