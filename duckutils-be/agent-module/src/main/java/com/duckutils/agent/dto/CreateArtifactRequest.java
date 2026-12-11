package com.duckutils.agent.dto;

import com.duckutils.agent.enums.ArtifactType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** The content may be empty: the user starts a blank document. */
public record CreateArtifactRequest(
        @NotNull ArtifactType type,
        @NotBlank @Size(max = 255) String title,
        String contentText
) {
}
