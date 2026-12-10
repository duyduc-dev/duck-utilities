package com.duckutils.agent.dto;

import com.duckutils.agent.entities.AgentConversationMessage;
import com.duckutils.agent.enums.MessageRole;
import com.duckutils.agent.enums.MessageStatus;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** A message as the frontend reads it. {@code attachments} is empty when there are none. */
public record ConversationMessageResponse(
        UUID id,
        MessageRole role,
        String content,
        List<AttachmentResponse> attachments,
        MessageStatus status,
        Instant createdAt
) {

    public ConversationMessageResponse {
        attachments = attachments == null ? List.of() : List.copyOf(attachments);
    }

    public static ConversationMessageResponse from(AgentConversationMessage message) {
        return from(message, List.of());
    }

    public static ConversationMessageResponse from(AgentConversationMessage message, List<AttachmentResponse> attachments) {
        return new ConversationMessageResponse(
                message.getId(),
                message.getRole(),
                message.getContent(),
                attachments,
                message.getStatus(),
                message.getCreatedAt());
    }
}
