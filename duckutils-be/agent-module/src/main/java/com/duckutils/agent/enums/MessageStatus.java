package com.duckutils.agent.enums;

import com.fasterxml.jackson.annotation.JsonValue;

import java.util.Locale;

public enum MessageStatus {
    COMPLETED, RUNNING, STOPPED, FAILED;

    /** The form sent to clients: "completed", "running", ... */
    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }
}
