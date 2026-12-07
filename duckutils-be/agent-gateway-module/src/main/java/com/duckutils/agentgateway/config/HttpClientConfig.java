package com.duckutils.agentgateway.config;

import com.duckutils.agentgateway.client.AgentApiClient;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.reactive.ReactorClientHttpConnector;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.support.WebClientAdapter;
import org.springframework.web.service.invoker.HttpServiceProxyFactory;
import reactor.netty.http.client.HttpClient;
import reactor.netty.resources.ConnectionProvider;

import java.time.Duration;

@Configuration
@RequiredArgsConstructor
public class HttpClientConfig {

    private final AgentClientConfig config;

    @Bean
    public WebClient agentWebClient() {
        ConnectionProvider provider = ConnectionProvider.builder("agent-pool")
                .maxConnections(50)
                .pendingAcquireMaxCount(100)
                .pendingAcquireTimeout(Duration.ofSeconds(config.getConnectTimeoutSeconds()))
                .maxIdleTime(Duration.ofSeconds(30))
                .maxLifeTime(Duration.ofMinutes(5))
                .build();

        HttpClient httpClient = HttpClient.create(provider)
                .responseTimeout(Duration.ofSeconds(config.getReadTimeoutSeconds()))
                .followRedirect(config.isFollowRedirects())
                .compress(true);

        return WebClient.builder()
                .baseUrl(config.getBaseUrl())
                .defaultHeader(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
                .defaultHeader("X-API-Key", config.getApiKey() == null ? "" : config.getApiKey())
                .clientConnector(new ReactorClientHttpConnector(httpClient))
                .codecs(cfg -> cfg.defaultCodecs().maxInMemorySize(10 * 1024 * 1024))
                .build();
    }

    @Bean
    public HttpServiceProxyFactory agentHttpServiceProxyFactory(WebClient agentWebClient) {
        return HttpServiceProxyFactory.builderFor(WebClientAdapter.create(agentWebClient)).build();
    }

    @Bean
    public AgentApiClient agentApiClient(HttpServiceProxyFactory factory) {
        return factory.createClient(AgentApiClient.class);
    }
}