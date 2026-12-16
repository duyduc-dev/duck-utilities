package com.duckutils.core.client;

import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.core.config.AppConfig;
import com.fasterxml.jackson.databind.JsonNode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;

import java.time.Duration;

/** The internal ops service. */
@Component
@Slf4j
public class OpsClient {

    private static final Duration TIMEOUT = Duration.ofSeconds(10);

    private final AppConfig.OpsConfig config;
    private final WebClient webClient;

    @Autowired
    public OpsClient(AppConfig appConfig) {
        this(appConfig, WebClient.create());
    }

    OpsClient(AppConfig appConfig, WebClient webClient) {
        this.config = appConfig.getOps();
        this.webClient = webClient;
    }

    /** The server's health, as the ops service says it. */
    public JsonNode health() {
        String baseUrl = config.getBaseUrl().strip().replaceAll("/+$", "");
        if (baseUrl.isEmpty() || config.getSecret().isBlank()) {
            throw unavailable("Server health is not configured (OPS_BASE_URL, OPS_SECRET)");
        }
        JsonNode body;
        try {
            body = webClient.get()
                    .uri(baseUrl + "/health")
                    .header("X-Ops-Secret", config.getSecret())
                    .retrieve()
                    .bodyToMono(JsonNode.class)
                    .block(TIMEOUT);
        } catch (RuntimeException e) {
            log.warn("No server health from the ops service: {}", e.getMessage());
            throw unavailable("The ops service could not be reached");
        }
        if (body == null || !body.isObject()) {
            throw unavailable("The ops service sent no server health");
        }
        return body;
    }

    private static ApiException unavailable(String message) {
        return new ApiException(ResponseStatus.SERVICE_UNAVAILABLE, message);
    }
}
