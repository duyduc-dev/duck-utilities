package com.duckutils.agent.entities;

import com.fasterxml.jackson.annotation.JsonValue;

import java.util.List;
import java.util.Locale;

public enum PdfTranslationStatus {
    QUEUED, RUNNING, COMPLETED, FAILED, CANCELLED;

    public static final List<PdfTranslationStatus> ACTIVE = List.of(QUEUED, RUNNING);

    public boolean isActive() {
        return ACTIVE.contains(this);
    }

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }
}
