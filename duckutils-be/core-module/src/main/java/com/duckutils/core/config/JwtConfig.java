package com.duckutils.core.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

import java.time.Duration;

@Data
@Configuration
@ConfigurationProperties(prefix = "app.jwt")
public class JwtConfig {

    private String secret;
    private long expiration;
    private long refreshExpiration;
    /** How long a just-exchanged refresh token may be exchanged again, in case the answer was lost. */
    private Duration refreshGrace = Duration.ofSeconds(60);
}