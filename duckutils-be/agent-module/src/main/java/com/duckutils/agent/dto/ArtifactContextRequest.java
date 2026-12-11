package com.duckutils.agent.dto;

import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

/**
 * What a message is about. {@code artifactId} is the artifact the user has open and {@code selection} the passage
 * selected in it; the assistant is told the message is about that one. {@code mentionedIds} are the artifacts the user
 * picked with @ in the message. Each of them joins the conversation when the message is sent.
 */
public record ArtifactContextRequest(
        UUID artifactId,
        @Size(max = 20000) String selection,
        @Size(max = 10) List<UUID> mentionedIds
) {

    public ArtifactContextRequest(UUID artifactId, String selection) {
        this(artifactId, selection, null);
    }
}
