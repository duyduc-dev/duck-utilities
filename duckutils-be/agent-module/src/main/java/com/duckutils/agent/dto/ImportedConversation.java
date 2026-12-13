package com.duckutils.agent.dto;

import java.util.List;

/** One conversation of an {@link ImportConversationsRequest}. Dates are ISO 8601. */
public record ImportedConversation(
        String externalId,
        String title,
        String createdAt,
        String updatedAt,
        List<Message> messages
) {

    /** {@code attachmentIds} is optional: files the user uploaded and has not sent yet. */
    public record Message(String role, String content, String createdAt, List<String> attachmentIds) {
    }
}
