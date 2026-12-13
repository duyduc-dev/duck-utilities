package com.duckutils.agent.dto;

import java.util.List;
import java.util.UUID;

/**
 * A conversation with its messages in order: all of them, or only the newest when a limit was asked for, and then
 * {@code hasMoreMessages} says that there are older ones.
 */
public record ConversationResponse(
        UUID id, String title, List<ConversationMessageResponse> messages, boolean hasMoreMessages) {
}
