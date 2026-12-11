package com.duckutils.agent.dto;

import com.duckutils.agent.entities.AgentArtifact;
import com.duckutils.agent.enums.ArtifactType;

import java.time.Instant;
import java.util.UUID;

/**
 * An artifact in a list: no content, only the start of its text for the card.
 *
 * @param preview           the first characters of the text, stripped; empty for a blank document
 * @param conversationCount how many conversations use it
 */
public record ArtifactSummaryResponse(
        UUID id,
        ArtifactType type,
        String title,
        int version,
        boolean pinned,
        Instant updatedAt,
        Instant lastOpenedAt,
        String preview,
        long conversationCount
) {

    /** How many characters of the text a card shows. */
    public static final int PREVIEW_LENGTH = 300;

    public ArtifactSummaryResponse {
        preview = preview == null ? "" : preview.strip();
    }

    public static ArtifactSummaryResponse from(AgentArtifact artifact, long conversationCount) {
        String text = artifact.getContentText();
        return new ArtifactSummaryResponse(
                artifact.getId(),
                artifact.getType(),
                artifact.getTitle(),
                artifact.getVersion(),
                artifact.isPinned(),
                artifact.getUpdatedAt(),
                artifact.getLastOpenedAt(),
                text.substring(0, Math.min(text.length(), PREVIEW_LENGTH)),
                conversationCount);
    }
}
