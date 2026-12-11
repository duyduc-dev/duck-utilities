package com.duckutils.agent.enums;

import com.fasterxml.jackson.annotation.JsonValue;

import java.util.Locale;

/** What a reply did to an artifact. */
public enum ArtifactAction {
    CREATED, UPDATED;

    /** The form sent to clients: "created", "updated". */
    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }
}
