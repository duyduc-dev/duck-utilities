package com.duckutils.agent.entities;

import com.fasterxml.jackson.annotation.JsonValue;

import java.util.List;
import java.util.Locale;

public enum PdfTranslationStatus {
    QUEUED, RUNNING, COMPLETED, FAILED, CANCELLED;

    /** Statuses that can still change. */
    public static final List<PdfTranslationStatus> UNFINISHED = List.of(QUEUED, RUNNING);

    public boolean isFinished() {
        return !UNFINISHED.contains(this);
    }

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }
}
