package com.duckutils.agent.enums;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

import java.time.Duration;
import java.util.Locale;

/** The two windows that usage is counted in. */
public enum UsageScope {

    SESSION(Duration.ofHours(5)),
    WEEK(Duration.ofDays(7));

    private final Duration length;

    UsageScope(Duration length) {
        this.length = length;
    }

    public Duration length() {
        return length;
    }

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static UsageScope of(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
