package com.duckutils.agent.dto;

import com.duckutils.agent.entities.AgentConversationMessage;
import com.duckutils.agent.enums.MessageRole;
import com.duckutils.agent.enums.MessageStatus;

import java.time.Instant;
import java.util.UUID;

/** A message as the frontend reads it. Attachments are not supported yet, so it is always null. */
public record ConversationMessageResponse(
        UUID id,
        MessageRole role,
        String content,
        Object attachment,
        MessageStatus status,
        Instant createdAt
) {

    public static ConversationMessageResponse from(AgentConversationMessage message) {
        return new ConversationMessageResponse(
                message.getId(),
                message.getRole(),
                message.getContent(),
                null,
                message.getStatus(),
                message.getCreatedAt());
    }
}
