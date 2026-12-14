package com.duckutils.agent.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** A past chat the agent found. */
public record ConversationSearchResult(UUID conversationId, String title, Instant updatedAt, List<Snippet> snippets) {

    public record Snippet(String role, String text) {

        @Override
        public String toString() {
            return "Snippet[role=" + role + "]";
        }
    }
}
