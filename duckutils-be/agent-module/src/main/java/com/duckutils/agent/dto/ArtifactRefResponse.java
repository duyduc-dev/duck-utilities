package com.duckutils.agent.dto;

import com.duckutils.agent.enums.ArtifactAction;
import com.duckutils.agent.enums.ArtifactType;

import java.util.UUID;

/**
 * An artifact a reply made or changed: the card in the reply. {@code version} is the one the reply wrote;
 * {@code versionBefore} is the one it started from, null when the reply made the artifact. It is what Undo goes back to.
 */
public record ArtifactRefResponse(
        UUID id,
        ArtifactType type,
        String title,
        int version,
        ArtifactAction action,
        Integer versionBefore
) {
}
