package com.duckutils.agent.dto;

import com.duckutils.agent.entities.AgentArtifact;
import com.duckutils.agent.enums.ArtifactType;

import java.time.Instant;
import java.util.UUID;

/** An artifact in a list: no content. */
public record ArtifactSummaryResponse(
        UUID id,
        ArtifactType type,
        String title,
        int version,
        boolean pinned,
        Instant updatedAt,
        Instant lastOpenedAt
) {

    public static ArtifactSummaryResponse from(AgentArtifact artifact) {
        return new ArtifactSummaryResponse(
                artifact.getId(),
                artifact.getType(),
                artifact.getTitle(),
                artifact.getVersion(),
                artifact.isPinned(),
                artifact.getUpdatedAt(),
                artifact.getLastOpenedAt());
    }
}
