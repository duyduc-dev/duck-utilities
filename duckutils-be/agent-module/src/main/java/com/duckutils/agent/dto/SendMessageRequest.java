package com.duckutils.agent.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

/**
 * {@code modelId} is optional: the agent's default model answers when it is blank. {@code attachmentIds} is
 * optional: uploaded, not yet sent attachments of the user, at most 10, kept in the order given.
 * {@code artifactContext} is optional: the document the user has open. {@code clientTools} is optional: the tools
 * a command line client runs on the user's machine; only such a client sends it.
 * {@code browserConnected} is optional: true when the Duck extension is connected and can run browser actions.
 */
public record SendMessageRequest(
        @NotBlank @Size(max = 32000) String content,
        @Size(max = 100) String modelId,
        @Size(max = 10) List<UUID> attachmentIds,
        @Valid ArtifactContextRequest artifactContext,
        @Size(max = 4) List<@NotNull @Pattern(regexp = "read_file|list_files|edit_file|run_command") String> clientTools,
        Boolean browserConnected
) {
    public SendMessageRequest(
            String content,
            String modelId,
            List<UUID> attachmentIds,
            ArtifactContextRequest artifactContext,
            List<String> clientTools
    ) {
        this(content, modelId, attachmentIds, artifactContext, clientTools, null);
    }

    public SendMessageRequest(String content, String modelId) {
        this(content, modelId, null, null, null);
    }

    public SendMessageRequest(String content, String modelId, List<UUID> attachmentIds) {
        this(content, modelId, attachmentIds, null, null);
    }

    public SendMessageRequest(
            String content,
            String modelId,
            List<UUID> attachmentIds,
            ArtifactContextRequest artifactContext
    ) {
        this(content, modelId, attachmentIds, artifactContext, null);
    }
}
