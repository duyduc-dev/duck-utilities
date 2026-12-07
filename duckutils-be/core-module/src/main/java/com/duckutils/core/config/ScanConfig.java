package com.duckutils.core.config;

import org.springframework.boot.autoconfigure.domain.EntityScan;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;

/**
 * The application class lives in com.duckutils.core, but beans, entities and repositories sit in
 * other modules (com.duckutils.common, com.duckutils.usermanagement).
 */
@Configuration
@ComponentScan("com.duckutils")
@EntityScan("com.duckutils")
@EnableJpaRepositories("com.duckutils")
public class ScanConfig {
}