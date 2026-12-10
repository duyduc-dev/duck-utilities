package com.duckutils.agent.dto;

import java.util.UUID;

/** A reply that is saved as running and ready to stream. */
public record PreparedReply(
        UUID userId,
        UUID conversationId,
        ConversationMessageResponse userMessage,
        UUID assistantMessageId,
        AgentReplyRequest request,
        /** True when this is the first message, so the conversation still needs a title. */
        boolean firstMessage
) {
}
