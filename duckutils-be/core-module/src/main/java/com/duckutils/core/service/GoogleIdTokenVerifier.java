package com.duckutils.core.service;

import com.duckutils.core.config.AppConfig;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Checks a Google ID token on the server: the signature (Google's published keys), the issuer, that it was
 * issued for our client id, that it has not expired and that Google verified the email.
 */
@Component
@Slf4j
public class GoogleIdTokenVerifier {

    static final String JWKS_URI = "https://www.googleapis.com/oauth2/v3/certs";
    private static final List<String> ISSUERS = List.of("https://accounts.google.com", "accounts.google.com");

    /** What the app uses of a verified token. */
    public record GoogleIdentity(String sub, String email, String givenName, String familyName, String picture) {
    }

    /** The token is not valid; the reason is for the log only. */
    public static class InvalidGoogleTokenException extends RuntimeException {
        public InvalidGoogleTokenException(String message, Throwable cause) {
            super(message, cause);
        }
    }

    private final String clientId;
    private final JwtDecoder decoder;

    @Autowired
    public GoogleIdTokenVerifier(AppConfig config) {
        this(config.getAuth().getGoogle().getClientId(),
                NimbusJwtDecoder.withJwkSetUri(JWKS_URI).build());
    }

    /** {@code signatureDecoder} checks the signature; the other checks are added here. */
    GoogleIdTokenVerifier(String clientId, NimbusJwtDecoder signatureDecoder) {
        this.clientId = clientId == null ? "" : clientId.trim();
        signatureDecoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                new JwtTimestampValidator(),
                issuerValidator(),
                audienceValidator(this.clientId),
                identityValidator()));
        this.decoder = signatureDecoder;
    }

    public boolean isConfigured() {
        return !clientId.isEmpty();
    }

    /** Fails with {@link InvalidGoogleTokenException} for anything that is not a good token for this app. */
    public GoogleIdentity verify(String credential) {
        if (!isConfigured()) {
            throw new IllegalStateException("Google login is not configured");
        }
        Jwt jwt;
        try {
            jwt = decoder.decode(credential);
        } catch (JwtException | IllegalArgumentException e) {
            throw new InvalidGoogleTokenException("Google ID token rejected: " + e.getMessage(), e);
        }
        return new GoogleIdentity(
                jwt.getSubject(),
                jwt.getClaimAsString("email"),
                jwt.getClaimAsString("given_name"),
                jwt.getClaimAsString("family_name"),
                jwt.getClaimAsString("picture"));
    }

    private static OAuth2TokenValidator<Jwt> issuerValidator() {
        return jwt -> ISSUERS.contains(jwt.getClaimAsString("iss"))
                ? OAuth2TokenValidatorResult.success() : failure("wrong issuer");
    }

    private static OAuth2TokenValidator<Jwt> audienceValidator(String clientId) {
        return jwt -> !clientId.isEmpty() && jwt.getAudience() != null && jwt.getAudience().contains(clientId)
                ? OAuth2TokenValidatorResult.success() : failure("wrong audience");
    }

    /** A subject, an email and an email that Google has verified (a boolean, or "true" as text). */
    private static OAuth2TokenValidator<Jwt> identityValidator() {
        return jwt -> {
            Object verified = jwt.getClaims().get("email_verified");
            boolean emailVerified = Boolean.TRUE.equals(verified) || "true".equals(verified);
            if (jwt.getSubject() == null || jwt.getSubject().isBlank()
                    || jwt.getClaimAsString("email") == null || jwt.getClaimAsString("email").isBlank()) {
                return failure("no subject or email");
            }
            return emailVerified ? OAuth2TokenValidatorResult.success() : failure("email not verified");
        };
    }

    private static OAuth2TokenValidatorResult failure(String description) {
        return OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token", description, null));
    }
}
