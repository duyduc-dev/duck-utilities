package com.duckutils.agent.dto;

import java.util.List;

/** Older messages of a conversation, oldest first; {@code hasMore} says that there are still older ones. */
public record MessagePageResponse(List<ConversationMessageResponse> items, boolean hasMore) {
}
