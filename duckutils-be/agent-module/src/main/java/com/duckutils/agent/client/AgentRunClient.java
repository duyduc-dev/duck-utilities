package com.duckutils.agent.client;

import com.duckutils.agent.dto.AgentRunSnapshot;
import com.duckutils.agent.exception.AgentCallException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientResponseException;
import reactor.core.publisher.Mono;

import java.time.Duration;
import java.util.Map;
import java.util.Optional;

/** Runs of the agent service on behalf of one user. */
@Component
@RequiredArgsConstructor
@Slf4j
public class AgentRunClient {

    private static final String USER_HEADER = "X-User-Id";
    private static final Duration TIMEOUT = Duration.ofSeconds(15);

    private final WebClient agentWebClient;

    /** Starts a run that goes on by itself; the agent has recorded it when this returns. */
    public void startRun(
            String threadId,
            String userId,
            String workflow,
            Map<String, Object> payload
    ) {
        Map<String, Object> body = Map.of(
                "message", "",
                "thread_id", threadId,
                "workflow", workflow,
                "payload", payload
        );
        try {
            agentWebClient.post()
                    .uri("/chat/stream")
                    .header(USER_HEADER, userId)
                    .accept(MediaType.APPLICATION_JSON) // 202 with the ids instead of an event stream
                    .bodyValue(body)
                    .retrieve()
                    .bodyToMono(new ParameterizedTypeReference<Map<String, Object>>() {
                    })
                    .block(TIMEOUT);
        } catch (RuntimeException e) {
            boolean rejected = e instanceof WebClientResponseException response
                    && response.getStatusCode().is4xxClientError();
            log.warn("Could not start the run on the agent service: {}", e.getMessage());
            throw new AgentCallException("Could not start the run on the agent service", rejected, e);
        }
    }

    /** Empty when the agent does not know the run. */
    public Optional<AgentRunSnapshot> findRun(String threadId, String userId) {
        try {
            return agentWebClient.get()
                    .uri("/runs/{threadId}", threadId)
                    .header(USER_HEADER, userId)
                    .retrieve()
                    .bodyToMono(AgentRunSnapshot.class)
                    .onErrorResume(WebClientResponseException.NotFound.class, e -> Mono.empty())
                    .blockOptional(TIMEOUT);
        } catch (RuntimeException e) {
            boolean rejected = e instanceof WebClientResponseException response
                    && response.getStatusCode().is4xxClientError();
            log.warn("Could not read the run on the agent service: {}", e.getMessage());
            throw new AgentCallException("Could not read the run on the agent service", rejected, e);
        }
    }

    public void cancelRun(String threadId, String userId) {
        try {
            agentWebClient.post()
                    .uri("/runs/{threadId}/cancel", threadId)
                    .header(USER_HEADER, userId)
                    .retrieve()
                    .toBodilessEntity()
                    .onErrorResume(WebClientResponseException.NotFound.class, e -> Mono.empty())
                    .block(TIMEOUT);
        } catch (RuntimeException e) {
            boolean rejected = e instanceof WebClientResponseException response
                    && response.getStatusCode().is4xxClientError();
            log.warn("Could not cancel the run on the agent service: {}", e.getMessage());
            throw new AgentCallException("Could not cancel the run on the agent service", rejected, e);
        }
    }
}
