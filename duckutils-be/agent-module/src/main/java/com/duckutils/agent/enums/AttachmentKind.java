package com.duckutils.agent.enums;

import com.fasterxml.jackson.annotation.JsonValue;

import java.util.Locale;

/** What an attachment is: a picture the model can look at, or a document it can read. */
public enum AttachmentKind {
    IMAGE, FILE;

    /** The form sent to clients and to the agent: "image", "file". */
    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }
}
