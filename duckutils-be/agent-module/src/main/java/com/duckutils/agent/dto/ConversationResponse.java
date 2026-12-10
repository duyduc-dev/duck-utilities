package com.duckutils.agent.dto;

import java.util.List;
import java.util.UUID;

/** A conversation with its messages in order. */
public record ConversationResponse(UUID id, String title, List<ConversationMessageResponse> messages) {
}
