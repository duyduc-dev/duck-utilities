package com.duckutils.agent.enums;

import com.fasterxml.jackson.annotation.JsonValue;

import java.util.Locale;

/** Who wrote a version of an artifact. */
public enum ArtifactAuthor {
    USER, ASSISTANT;

    /** The form sent to clients: "user" or "assistant". */
    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }
}
