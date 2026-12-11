package com.duckutils.agent.dto;

import com.duckutils.agent.enums.ArtifactAuthor;

import java.time.Instant;
import java.util.UUID;

/**
 * One kept version of an artifact. For a version the assistant wrote, {@code conversationId} and
 * {@code conversationTitle} say which chat it came from; they are null when that chat was deleted.
 */
public record ArtifactVersionResponse(
        int version,
        ArtifactAuthor author,
        Instant createdAt,
        UUID conversationId,
        String conversationTitle
) {
}
