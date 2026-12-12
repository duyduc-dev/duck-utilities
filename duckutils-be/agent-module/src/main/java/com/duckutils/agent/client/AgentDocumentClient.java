package com.duckutils.agent.client;

import com.duckutils.agent.exception.AgentCallException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientResponseException;

import java.time.Duration;
import java.util.Map;

/** Prints documents to PDF on the agent service, which uses the browser service. */
@Component
@RequiredArgsConstructor
@Slf4j
public class AgentDocumentClient {

    private static final Duration TIMEOUT = Duration.ofSeconds(60);

    private final WebClient agentWebClient;

    /** The PDF of a self-contained HTML document. */
    public byte[] toPdf(String html) {
        try {
            return agentWebClient.post()
                    .uri("/documents/pdf")
                    .accept(MediaType.APPLICATION_PDF)
                    .bodyValue(Map.of("html", html))
                    .retrieve()
                    .bodyToMono(byte[].class)
                    .block(TIMEOUT);
        } catch (RuntimeException e) {
            boolean rejected = e instanceof WebClientResponseException response
                    && response.getStatusCode().is4xxClientError();
            log.warn("Could not print the document on the agent service: {}", e.getMessage());
            throw new AgentCallException("Could not print the document on the agent service", rejected, e);
        }
    }
}
