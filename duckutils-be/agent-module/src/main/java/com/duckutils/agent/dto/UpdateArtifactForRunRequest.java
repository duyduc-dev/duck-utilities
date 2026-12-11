package com.duckutils.agent.dto;

import jakarta.validation.constraints.NotNull;

/**
 * A change by the assistant. {@code basedOnVersion} is the version the new text was made from: a newer one in the
 * database turns the change away, so the assistant reads again instead of overwriting.
 */
public record UpdateArtifactForRunRequest(
        @NotNull String contentText,
        @NotNull Integer basedOnVersion
) {
}
