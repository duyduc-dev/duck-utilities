package com.duckutils.agent.enums;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

import java.util.List;
import java.util.Locale;

/** What a reset clears. Not a {@link UsageScope}: {@code ALL} is no window that usage is counted in. */
public enum UsageResetScope {

    SESSION(List.of(UsageScope.SESSION)),
    WEEK(List.of(UsageScope.WEEK)),
    ALL(List.of(UsageScope.SESSION, UsageScope.WEEK));

    private final List<UsageScope> windows;

    UsageResetScope(List<UsageScope> windows) {
        this.windows = windows;
    }

    public List<UsageScope> windows() {
        return windows;
    }

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static UsageResetScope of(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
