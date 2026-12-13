package com.duckutils.agent.dto;

import com.duckutils.agent.entities.AgentArtifact;
import com.duckutils.agent.enums.ArtifactType;
import com.fasterxml.jackson.databind.JsonNode;

import java.time.Instant;
import java.util.UUID;

/**
 * One artifact with its content, as the frontend reads it. {@code contentJson} is the editor's form and is only
 * valid when {@code jsonVersion} equals {@code version}.
 */
public record ArtifactResponse(
        UUID id,
        ArtifactType type,
        String title,
        String contentText,
        JsonNode contentJson,
        Integer jsonVersion,
        int version,
        boolean pinned,
        UUID originConversationId,
        Instant createdAt,
        Instant updatedAt,
        PageSettings pageSettings
) {

    public static ArtifactResponse from(AgentArtifact artifact) {
        return of(artifact, artifact.getContentJson(), artifact.getPageSettings());
    }

    /** Without the editor's form and the page settings, for the agent, which only reads text. */
    public static ArtifactResponse textOnly(AgentArtifact artifact) {
        return of(artifact, null, null);
    }

    private static ArtifactResponse of(AgentArtifact artifact, JsonNode stored, PageSettings pageSettings) {
        // a null written to a JSONB column can come back as the JSON literal null
        JsonNode contentJson = stored == null || stored.isNull() ? null : stored;
        return new ArtifactResponse(
                artifact.getId(),
                artifact.getType(),
                artifact.getTitle(),
                artifact.getContentText(),
                contentJson,
                contentJson == null ? null : artifact.getJsonVersion(),
                artifact.getVersion(),
                artifact.isPinned(),
                artifact.getOriginConversationId(),
                artifact.getCreatedAt(),
                artifact.getUpdatedAt(),
                pageSettings);
    }
}
