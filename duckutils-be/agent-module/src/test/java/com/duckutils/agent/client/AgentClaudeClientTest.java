package com.duckutils.agent.client;

import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.web.reactive.function.client.ClientRequest;
import org.springframework.web.reactive.function.client.ClientResponse;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Mono;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class AgentClaudeClientTest {

    private final List<ClientRequest> requests = new ArrayList<>();

    private AgentClaudeClient client(HttpStatus status, String body) {
        return new AgentClaudeClient(WebClient.builder()
                .baseUrl("http://agent/api/v1")
                .exchangeFunction(request -> {
                    requests.add(request);
                    return Mono.just(ClientResponse.create(status)
                            .header("Content-Type", "application/json")
                            .body(body)
                            .build());
                })
                .build());
    }

    @Test
    void theListIsPassedOnAsItIs() {
        var list = client(HttpStatus.OK, "{\"enabled\":false,\"maxAgents\":3,\"agents\":[]}").list();

        assertThat(list.path("enabled").asBoolean()).isFalse();
        assertThat(list.path("maxAgents").asInt()).isEqualTo(3);
        assertThat(requests.get(0).url().getPath()).isEqualTo("/api/v1/claude-agents");
    }

    @Test
    void closingDeletesTheAgent() {
        client(HttpStatus.NO_CONTENT, "").close("duck-chat-1");

        assertThat(requests.get(0).method()).isEqualTo(HttpMethod.DELETE);
        assertThat(requests.get(0).url().getPath()).isEqualTo("/api/v1/claude-agents/duck-chat-1");
    }

    @Test
    void theAgentsRefusalsKeepTheirMeaning() {
        Map.of(HttpStatus.BAD_REQUEST, ResponseStatus.BAD_REQUEST,
                HttpStatus.NOT_FOUND, ResponseStatus.NOT_FOUND,
                HttpStatus.CONFLICT, ResponseStatus.CONFLICT,
                HttpStatus.UNAUTHORIZED, ResponseStatus.EXTERNAL_SERVICE_ERROR)
                .forEach((agent, ours) -> assertThatThrownBy(() -> client(agent, "").close("duck-chat-1"))
                        .isInstanceOfSatisfying(ApiException.class,
                                e -> assertThat(e.getResponseStatus()).isEqualTo(ours)));
    }

    @Test
    void aFailingAgentServiceIsABadGateway() {
        assertThatThrownBy(() -> client(HttpStatus.INTERNAL_SERVER_ERROR, "").list())
                .isInstanceOfSatisfying(ApiException.class,
                        e -> assertThat(e.getResponseStatus()).isEqualTo(ResponseStatus.EXTERNAL_SERVICE_ERROR));
    }
}
