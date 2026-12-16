package com.duckutils.agent.client;

import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.fasterxml.jackson.databind.JsonNode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientResponseException;

import java.time.Duration;

/** The agent service's running Claude chat agents, for the admin pages. */
@Component
@Slf4j
public class AgentClaudeClient {

    private static final Duration TIMEOUT = Duration.ofSeconds(30);

    private final WebClient agentWebClient;

    public AgentClaudeClient(WebClient agentWebClient) {
        this.agentWebClient = agentWebClient;
    }

    /** The answer of the agent service, as it is. */
    public JsonNode list() {
        JsonNode body;
        try {
            body = agentWebClient.get()
                    .uri("/claude-agents")
                    .retrieve()
                    .bodyToMono(JsonNode.class)
                    .block(TIMEOUT);
        } catch (RuntimeException e) {
            log.warn("Could not read the Claude agents: {}", e.getMessage());
            throw unavailable("Could not read the Claude agents from the agent service");
        }
        if (body == null || !body.isObject()) {
            throw unavailable("The agent service sent no list of Claude agents");
        }
        return body;
    }

    public void close(String name) {
        try {
            agentWebClient.delete()
                    .uri("/claude-agents/{name}", name)
                    .retrieve()
                    .toBodilessEntity()
                    .block(TIMEOUT);
        } catch (WebClientResponseException e) {
            log.warn("The agent service did not close the Claude agent {}: {}", name, e.getStatusCode());
            throw switch (e.getStatusCode().value()) {
                case 400 -> new ApiException(ResponseStatus.BAD_REQUEST, "This agent cannot be closed");
                case 404 -> new ResourceNotFoundException("Claude agent not found");
                case 409 -> new ApiException(ResponseStatus.CONFLICT, "The Claude agent is busy");
                default -> unavailable("The agent service did not close the Claude agent");
            };
        } catch (RuntimeException e) {
            log.warn("Could not close the Claude agent {}: {}", name, e.getMessage());
            throw unavailable("The agent service did not close the Claude agent");
        }
    }

    private static ApiException unavailable(String message) {
        return new ApiException(ResponseStatus.EXTERNAL_SERVICE_ERROR, message);
    }
}
