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

    private AuthConfig auth = new AuthConfig();

    @Data
    public static class AuthConfig {
        private GoogleConfig google = new GoogleConfig();
    }

    @Data
    public static class GoogleConfig {
        /** The OAuth Web client id the Google access tokens must be issued for; empty turns Google login off. */
        private String clientId = "";
    }

    @Data
    public static class CorsConfig {
        private List<String> allowedOrigins = List.of("http://localhost:5173", "http://localhost:3000");
    }
}