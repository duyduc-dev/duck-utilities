package com.duckutils.agent.dto;

import jakarta.validation.constraints.Size;

/** A change to the details of an artifact. A field left out stays as it is. */
public record UpdateArtifactRequest(
        @Size(max = 255) String title,
        Boolean pinned
) {
}
