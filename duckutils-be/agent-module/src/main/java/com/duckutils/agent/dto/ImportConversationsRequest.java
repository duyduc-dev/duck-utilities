package com.duckutils.agent.dto;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * Chats exported from another assistant. Each conversation is read on its own ({@link ImportedConversation}), so
 * that a broken one does not fail the others.
 */
public record ImportConversationsRequest(
        @NotNull @Pattern(regexp = "claude", message = "must be \'claude\'") String source,
        @NotNull @Size(min = 1, max = 20, message = "must hold 1 to 20 conversations") List<JsonNode> conversations
) {
}
