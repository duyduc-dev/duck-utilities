package com.duckutils.agent.dto;

import com.duckutils.agent.enums.ArtifactAction;
import com.duckutils.agent.enums.ArtifactType;

import java.util.UUID;

/** An artifact a reply made or changed: the card in the reply. {@code version} is the one the reply wrote. */
public record ArtifactRefResponse(UUID id, ArtifactType type, String title, int version, ArtifactAction action) {
}
