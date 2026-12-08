package com.duckutils.core.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

import java.util.List;

@Data
@Configuration
@ConfigurationProperties(prefix = "app")
public class AppConfig {

    private CorsConfig cors = new CorsConfig();
    /** Shared with the agent service; empty disables API key access. */
    private String internalApiKey = "";

    @Data
    public static class CorsConfig {
        private List<String> allowedOrigins = List.of("http://localhost:5173", "http://localhost:3000");
    }
}