package com.duckutils.agent.dto;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.NotNull;

/**
 * A save from the editor. {@code expectedVersion} is the version the editor last read: a newer one in the database
 * (the assistant or another tab saved) turns the save away instead of overwriting it.
 */
public record SaveArtifactRequest(
        @NotNull String contentText,
        JsonNode contentJson,
        @NotNull Integer expectedVersion
) {
}
