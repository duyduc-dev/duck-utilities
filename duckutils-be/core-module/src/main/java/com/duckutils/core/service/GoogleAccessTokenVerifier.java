package com.duckutils.core.service;

import com.duckutils.core.config.AppConfig;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import java.net.http.HttpClient;
import java.time.Duration;
import java.time.Instant;
import java.util.function.Supplier;

/**
 * Checks a Google OAuth access token by asking Google: that it was issued for our client id, that it has not
 * expired and that Google verified the email. The token is a secret: it is never put in a URL, a log or an
 * exception message.
 */
@Component
public class GoogleAccessTokenVerifier {

    static final String TOKENINFO_URI = "https://oauth2.googleapis.com/tokeninfo";
    static final String USERINFO_URI = "https://openidconnect.googleapis.com/v1/userinfo";
    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(5);
    private static final Duration READ_TIMEOUT = Duration.ofSeconds(10);

    /** What the app uses of a verified token. */
    public record GoogleIdentity(String sub, String email, String givenName, String familyName, String picture) {
    }

    /** The token is not valid; the reason is for the log only. */
    public static class InvalidGoogleTokenException extends RuntimeException {
        public InvalidGoogleTokenException(String message) {
            super(message);
        }
    }

    /** Google could not be asked, so nothing is known about the token. */
    public static class GoogleUnavailableException extends RuntimeException {
        public GoogleUnavailableException(String message) {
            super(message);
        }
    }

    private final String clientId;
    private final RestClient http;

    @Autowired
    public GoogleAccessTokenVerifier(AppConfig config) {
        this(config.getAuth().getGoogle().getClientId(), RestClient.builder().requestFactory(requestFactory()).build());
    }

    GoogleAccessTokenVerifier(String clientId, RestClient http) {
        this.clientId = clientId == null ? "" : clientId.trim();
        this.http = http;
    }

    private static JdkClientHttpRequestFactory requestFactory() {
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(CONNECT_TIMEOUT).build());
        factory.setReadTimeout(READ_TIMEOUT);
        return factory;
    }

    public boolean isConfigured() {
        return !clientId.isEmpty();
    }

    /**
     * Fails with {@link InvalidGoogleTokenException} for anything that is not a good token for this app, and
     * with {@link GoogleUnavailableException} when Google does not answer.
     */
    public GoogleIdentity verify(String accessToken) {
        if (!isConfigured()) {
            throw new IllegalStateException("Google login is not configured");
        }
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("access_token", accessToken);
        JsonNode info = ask("tokeninfo", () -> http.post()
                .uri(TOKENINFO_URI)
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .body(form)
                .retrieve()
                .body(JsonNode.class));

        // first of all: a token Google gave to another app must not sign anyone in here
        if (!clientId.equals(text(info, "aud"))) {
            throw new InvalidGoogleTokenException("wrong audience");
        }
        if (isExpired(info)) {
            throw new InvalidGoogleTokenException("expired");
        }
        String sub = text(info, "sub");
        String email = text(info, "email");
        if (sub == null || email == null) {
            throw new InvalidGoogleTokenException("no subject or email");
        }
        // a boolean, or "true" as text
        if (!"true".equals(info.path("email_verified").asText())) {
            throw new InvalidGoogleTokenException("email not verified");
        }

        JsonNode profile = ask("userinfo", () -> http.get()
                .uri(USERINFO_URI)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken)
                .retrieve()
                .body(JsonNode.class));
        if (!sub.equals(text(profile, "sub"))) {
            throw new InvalidGoogleTokenException("userinfo is of another subject");
        }
        return new GoogleIdentity(
                sub, email, text(profile, "given_name"), text(profile, "family_name"), text(profile, "picture"));
    }

    /** A refusal (4xx) is about the token; everything else is about reaching Google. */
    private static JsonNode ask(String endpoint, Supplier<JsonNode> call) {
        JsonNode answer;
        try {
            answer = call.get();
        } catch (RestClientResponseException e) {
            if (e.getStatusCode().is4xxClientError()
                    && !e.getStatusCode().isSameCodeAs(HttpStatus.TOO_MANY_REQUESTS)) {
                throw new InvalidGoogleTokenException(endpoint + " refused it: " + e.getStatusCode().value());
            }
            throw new GoogleUnavailableException(endpoint + " answered " + e.getStatusCode().value());
        } catch (RestClientException | IllegalArgumentException e) {
            // the class only: a message could quote the request
            throw new GoogleUnavailableException(endpoint + " failed: " + e.getClass().getSimpleName());
        }
        if (answer == null) {
            throw new GoogleUnavailableException(endpoint + " gave an empty answer");
        }
        return answer;
    }

    /** Both fields are seconds, as text; at least one must be there, and none may be over. */
    private static boolean isExpired(JsonNode info) {
        boolean hasExpiresIn = info.hasNonNull("expires_in");
        boolean hasExp = info.hasNonNull("exp");
        return (!hasExpiresIn && !hasExp)
                || (hasExpiresIn && info.path("expires_in").asLong(0) <= 0)
                || (hasExp && info.path("exp").asLong(0) <= Instant.now().getEpochSecond());
    }

    private static String text(JsonNode node, String field) {
        String value = node.path(field).asText("");
        return value.isBlank() || node.path(field).isNull() ? null : value;
    }
}
