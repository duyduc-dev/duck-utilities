package com.duckutils.agentgateway.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@Component
@ConfigurationProperties(prefix = "agent.gateway")
@Data
public class AgentGatewayConfig {

    private String baseUrl = "http://localhost:8000";
    private String apiKey;
    private int connectTimeoutSeconds = 30;
    private int readTimeoutSeconds = 300;
    private int maxRetries = 3;
}