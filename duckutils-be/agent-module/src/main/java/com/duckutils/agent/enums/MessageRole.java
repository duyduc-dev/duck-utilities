package com.duckutils.agent.enums;

import com.fasterxml.jackson.annotation.JsonValue;

import java.util.Locale;

public enum MessageRole {
    USER, ASSISTANT;

    /** The form sent to clients: "user", "assistant". */
    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }
}
