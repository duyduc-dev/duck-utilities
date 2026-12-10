package com.duckutils.core.service;

import com.duckutils.core.service.GoogleIdTokenVerifier.GoogleIdentity;
import com.duckutils.core.service.GoogleIdTokenVerifier.InvalidGoogleTokenException;
import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;

import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.time.Instant;
import java.util.Date;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class GoogleIdTokenVerifierTest {

    static final String CLIENT_ID = "123-abc.apps.googleusercontent.com";
    static KeyPair googleKey;
    static KeyPair otherKey;

    GoogleIdTokenVerifier verifier = new GoogleIdTokenVerifier(CLIENT_ID,
            NimbusJwtDecoder.withPublicKey((RSAPublicKey) googleKey.getPublic()).build());

    @BeforeAll
    static void keys() throws Exception {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        googleKey = generator.generateKeyPair();
        otherKey = generator.generateKeyPair();
    }

    /** A token that is good unless the test changes a claim. */
    static JWTClaimsSet.Builder good() {
        return new JWTClaimsSet.Builder()
                .issuer("https://accounts.google.com")
                .audience(CLIENT_ID)
                .subject("google-sub-1")
                .claim("email", "ann@example.com")
                .claim("email_verified", true)
                .claim("given_name", "Ann")
                .claim("family_name", "Lee")
                .claim("picture", "https://lh3.example/photo.png")
                .issueTime(new Date())
                .expirationTime(Date.from(Instant.now().plusSeconds(3600)));
    }

    static String sign(JWTClaimsSet.Builder claims, KeyPair key) throws JOSEException {
        SignedJWT jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.RS256), claims.build());
        jwt.sign(new RSASSASigner((RSAPrivateKey) key.getPrivate()));
        return jwt.serialize();
    }

    @Test
    void acceptsAValidTokenAndReadsTheIdentity() throws Exception {
        GoogleIdentity identity = verifier.verify(sign(good(), googleKey));

        assertThat(identity).isEqualTo(new GoogleIdentity(
                "google-sub-1", "ann@example.com", "Ann", "Lee", "https://lh3.example/photo.png"));
    }

    @Test
    void acceptsTheIssuerWithoutTheScheme() throws Exception {
        assertThat(verifier.verify(sign(good().issuer("accounts.google.com"), googleKey)).sub())
                .isEqualTo("google-sub-1");
    }

    @Test
    void acceptsEmailVerifiedGivenAsText() throws Exception {
        assertThat(verifier.verify(sign(good().claim("email_verified", "true"), googleKey)).email())
                .isEqualTo("ann@example.com");
    }

    @Test
    void rejectsAnotherAudience() throws Exception {
        String token = sign(good().audience("someone-else.apps.googleusercontent.com"), googleKey);

        assertThatThrownBy(() -> verifier.verify(token)).isInstanceOf(InvalidGoogleTokenException.class);
    }

    @Test
    void rejectsAnotherIssuer() throws Exception {
        String token = sign(good().issuer("https://evil.example.com"), googleKey);

        assertThatThrownBy(() -> verifier.verify(token)).isInstanceOf(InvalidGoogleTokenException.class);
    }

    @Test
    void rejectsAnExpiredToken() throws Exception {
        String token = sign(good().expirationTime(Date.from(Instant.now().minusSeconds(3600))), googleKey);

        assertThatThrownBy(() -> verifier.verify(token)).isInstanceOf(InvalidGoogleTokenException.class);
    }

    @Test
    void rejectsAnEmailGoogleHasNotVerified() throws Exception {
        assertThatThrownBy(() -> verifier.verify(sign(good().claim("email_verified", false), googleKey)))
                .isInstanceOf(InvalidGoogleTokenException.class);
        assertThatThrownBy(() -> verifier.verify(sign(good().claim("email_verified", null), googleKey)))
                .isInstanceOf(InvalidGoogleTokenException.class);
    }

    @Test
    void rejectsATokenSignedWithAnotherKey() throws Exception {
        String token = sign(good(), otherKey);

        assertThatThrownBy(() -> verifier.verify(token)).isInstanceOf(InvalidGoogleTokenException.class);
    }

    @Test
    void rejectsATokenWithoutAnEmailOrSubjectAndGarbage() throws Exception {
        assertThatThrownBy(() -> verifier.verify(sign(good().claim("email", null), googleKey)))
                .isInstanceOf(InvalidGoogleTokenException.class);
        assertThatThrownBy(() -> verifier.verify(sign(good().subject(null), googleKey)))
                .isInstanceOf(InvalidGoogleTokenException.class);
        assertThatThrownBy(() -> verifier.verify("not-a-jwt")).isInstanceOf(InvalidGoogleTokenException.class);
    }

    @Test
    void isNotConfiguredWithoutAClientIdAndAcceptsNothing() throws Exception {
        GoogleIdTokenVerifier unconfigured = new GoogleIdTokenVerifier("",
                NimbusJwtDecoder.withPublicKey((RSAPublicKey) googleKey.getPublic()).build());

        assertThat(unconfigured.isConfigured()).isFalse();
        assertThat(verifier.isConfigured()).isTrue();
    }
}
