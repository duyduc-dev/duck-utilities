package com.duckutils.core.config;

import lombok.Data;
import lombok.ToString;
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

    private OpsConfig ops = new OpsConfig();

    /** The internal ops service that reports the server's health. */
    @Data
    public static class OpsConfig {
        private String baseUrl = "";
        @ToString.Exclude
        private String secret = "";
    }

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
        // the web app in development, then the desktop app (Tauri): dev, release on macOS/Linux, release on Windows
        private List<String> allowedOrigins = List.of(
                "http://localhost:5173",
                "http://localhost:3000",
                "http://localhost:1420",
                "tauri://localhost",
                "http://tauri.localhost"
        );
    }
}