package com.duckutils.core.service;

import com.duckutils.core.service.GoogleAccessTokenVerifier.GoogleIdentity;
import com.duckutils.core.service.GoogleAccessTokenVerifier.GoogleUnavailableException;
import com.duckutils.core.service.GoogleAccessTokenVerifier.InvalidGoogleTokenException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.RestClient;

import java.io.IOException;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class GoogleAccessTokenVerifierTest {

    static final String CLIENT_ID = "123-abc.apps.googleusercontent.com";
    static final String TOKEN = "ya29.secret-token";

    private final ObjectMapper json = new ObjectMapper();
    private final RestClient.Builder builder = RestClient.builder();
    private final MockRestServiceServer google = MockRestServiceServer.bindTo(builder).build();
    private final GoogleAccessTokenVerifier verifier = new GoogleAccessTokenVerifier(CLIENT_ID, builder.build());

    /** A tokeninfo answer that is good unless the test changes a field. */
    private static Map<String, Object> good() {
        return new HashMap<>(Map.of(
                "aud", CLIENT_ID,
                "sub", "google-sub-1",
                "email", "ann@example.com",
                "email_verified", "true",
                "expires_in", "3599",
                "exp", String.valueOf(Instant.now().getEpochSecond() + 3599)));
    }

    private void tokeninfo(Map<String, Object> answer) throws IOException {
        var form = new LinkedMultiValueMap<String, String>();
        form.add("access_token", TOKEN);
        google.expect(requestTo(GoogleAccessTokenVerifier.TOKENINFO_URI))
                .andExpect(method(HttpMethod.POST))
                .andExpect(content().formData(form))
                .andRespond(withSuccess(json.writeValueAsString(answer), MediaType.APPLICATION_JSON));
    }

    private void userinfo(String sub) {
        google.expect(requestTo(GoogleAccessTokenVerifier.USERINFO_URI))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header("Authorization", "Bearer " + TOKEN))
                .andRespond(withSuccess("{\"sub\":\"" + sub + "\",\"given_name\":\"Ann\",\"family_name\":\"Lee\","
                        + "\"picture\":\"https://lh3.example/photo.png\"}", MediaType.APPLICATION_JSON));
    }

    private void assertRejected() {
        assertThatThrownBy(() -> verifier.verify(TOKEN))
                .isInstanceOf(InvalidGoogleTokenException.class)
                .hasMessageNotContaining(TOKEN);
    }

    @Test
    void acceptsAGoodTokenAndReadsTheIdentity() throws Exception {
        tokeninfo(good());
        userinfo("google-sub-1");

        assertThat(verifier.verify(TOKEN)).isEqualTo(new GoogleIdentity(
                "google-sub-1", "ann@example.com", "Ann", "Lee", "https://lh3.example/photo.png"));
        google.verify();
    }

    @Test
    void rejectsATokenIssuedToAnotherAppWithoutAskingForItsProfile() throws Exception {
        Map<String, Object> other = good();
        other.put("aud", "someone-else.apps.googleusercontent.com");
        tokeninfo(other);

        assertRejected();
        google.verify();
    }

    @Test
    void rejectsAnUnverifiedEmail() throws Exception {
        Map<String, Object> unverified = good();
        unverified.put("email_verified", "false");
        tokeninfo(unverified);
        assertRejected();

        google.reset();
        unverified.remove("email_verified");
        tokeninfo(unverified);
        assertRejected();
    }

    @Test
    void rejectsAnExpiredTokenAndOneWithoutASubjectOrEmail() throws Exception {
        for (Map.Entry<String, Object> change : Map.<String, Object>of(
                "expires_in", "0", "exp", "1", "sub", "", "email", "").entrySet()) {
            google.reset();
            Map<String, Object> answer = good();
            answer.put(change.getKey(), change.getValue());
            tokeninfo(answer);
            assertRejected();
        }
    }

    @Test
    void rejectsAProfileOfAnotherSubject() throws Exception {
        tokeninfo(good());
        userinfo("google-sub-2");

        assertRejected();
    }

    @Test
    void aTokenGoogleRefusesIsInvalid() {
        google.expect(requestTo(GoogleAccessTokenVerifier.TOKENINFO_URI))
                .andRespond(withStatus(HttpStatus.BAD_REQUEST));

        assertRejected();
    }

    @Test
    void googleFailingOrOutOfReachIsNotTheTokensFault() throws Exception {
        for (HttpStatus status : new HttpStatus[] {
                HttpStatus.INTERNAL_SERVER_ERROR, HttpStatus.SERVICE_UNAVAILABLE, HttpStatus.TOO_MANY_REQUESTS}) {
            google.reset();
            google.expect(requestTo(GoogleAccessTokenVerifier.TOKENINFO_URI)).andRespond(withStatus(status));
            assertThatThrownBy(() -> verifier.verify(TOKEN)).isInstanceOf(GoogleUnavailableException.class);
        }

        google.reset();
        tokeninfo(good());
        google.expect(requestTo(GoogleAccessTokenVerifier.USERINFO_URI))
                .andRespond(withException(new IOException("timed out")));
        assertThatThrownBy(() -> verifier.verify(TOKEN))
                .isInstanceOf(GoogleUnavailableException.class)
                .hasMessageNotContaining(TOKEN);
    }

    @Test
    void isNotConfiguredWithoutAClientId() {
        assertThat(new GoogleAccessTokenVerifier(" ", builder.build()).isConfigured()).isFalse();
        assertThat(verifier.isConfigured()).isTrue();
    }
}
