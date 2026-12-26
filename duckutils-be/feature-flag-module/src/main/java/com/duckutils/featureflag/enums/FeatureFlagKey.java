package com.duckutils.featureflag.enums;

import com.fasterxml.jackson.annotation.JsonValue;

import java.util.Optional;

/** The flags the code knows. A new flag is added here and in a migration that inserts its row. */
public enum FeatureFlagKey {

    /** On: the chat model picker shows the Claude models and the chat is answered with Claude Code (the Claude agent). */
    CLAUDE_AGENT("claude_agent"),
    BROWSER_TOOLS("browser_tools"),
    /** On unless an admin turns it off; the agent also takes a missing or unreachable flag as on. */
    PROMPT_CACHE("prompt_cache");

    private final String text;

    FeatureFlagKey(String text) {
        this.text = text;
    }

    /** The text stored in the database and shown in JSON, such as "claude_agent". */
    @JsonValue
    public String getText() {
        return text;
    }

    /** Empty when the text is not the text of any flag. */
    public static Optional<FeatureFlagKey> fromText(String text) {
        for (FeatureFlagKey key : values()) {
            if (key.text.equals(text)) {
                return Optional.of(key);
            }
        }
        return Optional.empty();
    }
}
