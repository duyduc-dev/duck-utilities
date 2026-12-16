package com.duckutils.core.client;

import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.core.config.AppConfig;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.reactive.function.client.ClientRequest;
import org.springframework.web.reactive.function.client.ClientResponse;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Mono;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class OpsClientTest {

    private final List<ClientRequest> requests = new ArrayList<>();

    private OpsClient client(String baseUrl, String secret, HttpStatus status, String body) {
        AppConfig config = new AppConfig();
        config.getOps().setBaseUrl(baseUrl);
        config.getOps().setSecret(secret);
        return new OpsClient(config, WebClient.builder()
                .exchangeFunction(request -> {
                    requests.add(request);
                    return Mono.just(ClientResponse.create(status)
                            .header("Content-Type", "application/json")
                            .body(body)
                            .build());
                })
                .build());
    }

    private static void assertUnavailable(OpsClient client) {
        assertThatThrownBy(client::health).isInstanceOfSatisfying(ApiException.class,
                e -> assertThat(e.getResponseStatus()).isEqualTo(ResponseStatus.SERVICE_UNAVAILABLE));
    }

    @Test
    void asksWithTheSecretAndPassesTheAnswerOn() {
        var health = client("http://ops:9000/", "s3cret", HttpStatus.OK, "{\"cpus\":4}").health();

        assertThat(health.path("cpus").asInt()).isEqualTo(4);
        assertThat(requests.get(0).url()).hasToString("http://ops:9000/health");
        assertThat(requests.get(0).headers().getFirst("X-Ops-Secret")).isEqualTo("s3cret");
    }

    @Test
    void notConfiguredIsUnavailableAndNothingIsSent() {
        assertUnavailable(client("", "s3cret", HttpStatus.OK, "{}"));
        assertUnavailable(client("http://ops", " ", HttpStatus.OK, "{}"));
        assertThat(requests).isEmpty();
    }

    @Test
    void aFailingOrEmptyAnswerIsUnavailable() {
        assertUnavailable(client("http://ops", "wrong", HttpStatus.UNAUTHORIZED, ""));
        assertUnavailable(client("http://ops", "s3cret", HttpStatus.OK, ""));
    }
}
