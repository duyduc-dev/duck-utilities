package com.duckutils.core.dto;

import com.fasterxml.jackson.databind.JsonNode;

/** What the agent sends to the webhook. The shape of the payload depends on the type. */
public record WebhookEvent(Type type, JsonNode payload) {

    public enum Type {
        /** The payload is the run record, as {@code GET /runs/{thread_id}} of the agent returns it. */
        TRANSLATION_PDF_CHANGE_STATUS,
        PDF_TO_WORD_CHANGE_STATUS
    }
}
