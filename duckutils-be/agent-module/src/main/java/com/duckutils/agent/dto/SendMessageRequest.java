package com.duckutils.agent.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

/**
 * {@code modelId} is optional: the agent's default model answers when it is blank. {@code attachmentIds} is
 * optional: uploaded, not yet sent attachments of the user, at most 10, kept in the order given.
 * {@code artifactContext} is optional: the document the user has open.
 */
public record SendMessageRequest(
        @NotBlank @Size(max = 32000) String content,
        @Size(max = 100) String modelId,
        @Size(max = 10) List<UUID> attachmentIds,
        @Valid ArtifactContextRequest artifactContext
) {
    public SendMessageRequest(String content, String modelId) {
        this(content, modelId, null, null);
    }

    public SendMessageRequest(String content, String modelId, List<UUID> attachmentIds) {
        this(content, modelId, attachmentIds, null);
    }
}
