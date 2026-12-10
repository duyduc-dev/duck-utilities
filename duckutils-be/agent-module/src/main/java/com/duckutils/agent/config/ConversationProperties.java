package com.duckutils.agent.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.time.Duration;

@Component
@ConfigurationProperties(prefix = "app.conversation")
@Data
public class ConversationProperties {

    /** Rough token budget of the history sent to the agent (characters / 4). */
    private int contextBudgetTokens = 24000;

    /** How often the text of a running reply is written to its row. */
    private Duration flushInterval = Duration.ofSeconds(1);

    /** A running reply nobody streams and nobody wrote to for this long has been orphaned. */
    private Duration orphanAfter = Duration.ofSeconds(30);

    private int maxTitleLength = 60;
}
