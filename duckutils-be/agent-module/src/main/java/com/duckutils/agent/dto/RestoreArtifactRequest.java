package com.duckutils.agent.dto;

import jakarta.validation.constraints.NotNull;

/**
 * Puts the content of an earlier version back, as a new version. {@code expectedVersion} is the version the user
 * sees now: if the artifact changed since, nothing is restored.
 */
public record RestoreArtifactRequest(
        @NotNull Integer version,
        @NotNull Integer expectedVersion
) {
}
