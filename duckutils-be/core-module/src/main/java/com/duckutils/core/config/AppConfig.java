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
    private JwtConfig jwt = new JwtConfig();
    /** Shared with the agent service; empty disables API key access. */
    private String internalApiKey = "";

    @Data
    public static class CorsConfig {
        private List<String> allowedOrigins = List.of("http://localhost:5173", "http://localhost:3000");
    }

    @Data
    public static class JwtConfig {
        private String secret = "your-super-secret-jwt-key-change-in-production-min-256-bits-for-hs256";
        private long expiration = 86400000;
        private long refreshExpiration = 604800000;
    }
}