package com.duckutils.agent.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

/**
 * {@code modelId} is optional: the agent's default model answers when it is blank. {@code attachmentIds} is
 * optional: uploaded, not yet sent attachments of the user, at most 5, kept in the order given.
 */
public record SendMessageRequest(
        @NotBlank @Size(max = 32000) String content,
        @Size(max = 100) String modelId,
        @Size(max = 5) List<UUID> attachmentIds
) {
    public SendMessageRequest(String content, String modelId) {
        this(content, modelId, null);
    }
}
