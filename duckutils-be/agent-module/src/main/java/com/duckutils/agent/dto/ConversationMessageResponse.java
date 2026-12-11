package com.duckutils.agent.dto;

import com.duckutils.agent.entities.AgentConversationMessage;
import com.duckutils.agent.enums.MessageRole;
import com.duckutils.agent.enums.MessageStatus;

import com.fasterxml.jackson.databind.JsonNode;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * A message as the frontend reads it. {@code attachments} and {@code artifacts} (the artifacts a reply made or
 * changed) are empty when there are none. {@code question} is what the reply asked the user to pick from, or null.
 */
public record ConversationMessageResponse(
        UUID id,
        MessageRole role,
        String content,
        List<AttachmentResponse> attachments,
        List<ArtifactRefResponse> artifacts,
        MessageStatus status,
        Instant createdAt,
        JsonNode question
) {

    public ConversationMessageResponse {
        attachments = attachments == null ? List.of() : List.copyOf(attachments);
        artifacts = artifacts == null ? List.of() : List.copyOf(artifacts);
    }

    public static ConversationMessageResponse from(AgentConversationMessage message) {
        return from(message, List.of());
    }

    public static ConversationMessageResponse from(AgentConversationMessage message, List<AttachmentResponse> attachments) {
        return from(message, attachments, List.of());
    }

    public static ConversationMessageResponse from(
            AgentConversationMessage message,
            List<AttachmentResponse> attachments,
            List<ArtifactRefResponse> artifacts
    ) {
        return new ConversationMessageResponse(
                message.getId(),
                message.getRole(),
                message.getContent(),
                attachments,
                artifacts,
                message.getStatus(),
                message.getCreatedAt(),
                message.getQuestion());
    }
}
