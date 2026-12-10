package com.duckutils.agent.dto;

import com.duckutils.agent.entities.AgentConversation;

import java.time.Instant;
import java.util.UUID;

public record ConversationSummaryResponse(UUID id, String title, Instant updatedAt) {

    public static ConversationSummaryResponse from(AgentConversation conversation) {
        return new ConversationSummaryResponse(
                conversation.getId(), conversation.getTitle(), conversation.getUpdatedAt());
    }
}
