package com.duckutils.agent.enums;

import com.fasterxml.jackson.annotation.JsonValue;

import java.util.Locale;

/** What an artifact is. Only {@code DOC} can be made so far; the others are named so the schema does not change. */
public enum ArtifactType {
    DOC, SHEET, SLIDES, DESIGN, CODE;

    /** The form sent to clients and to the agent: "doc", "sheet", ... */
    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }
}
