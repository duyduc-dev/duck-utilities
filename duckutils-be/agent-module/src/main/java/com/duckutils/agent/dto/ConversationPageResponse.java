package com.duckutils.agent.dto;

import java.util.List;

/** Part of the chat list, newest first; {@code nextCursor} asks for the part after it and is null at the end. */
public record ConversationPageResponse(List<ConversationSummaryResponse> items, String nextCursor) {
}
