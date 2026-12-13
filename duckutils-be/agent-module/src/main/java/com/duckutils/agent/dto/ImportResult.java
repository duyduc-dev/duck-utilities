package com.duckutils.agent.dto;

import com.fasterxml.jackson.annotation.JsonValue;

import java.util.Locale;
import java.util.UUID;

/** {@code conversationId} is null unless there is a conversation; {@code reason} is null for an imported one. */
public record ImportResult(String externalId, Status status, UUID conversationId, String reason) {

    public enum Status {
        IMPORTED, SKIPPED, FAILED;

        @JsonValue
        public String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    public static ImportResult imported(String externalId, UUID conversationId) {
        return new ImportResult(externalId, Status.IMPORTED, conversationId, null);
    }

    public static ImportResult skipped(String externalId, UUID conversationId, String reason) {
        return new ImportResult(externalId, Status.SKIPPED, conversationId, reason);
    }

    public static ImportResult failed(String externalId, String reason) {
        return new ImportResult(externalId, Status.FAILED, null, reason);
    }
}
