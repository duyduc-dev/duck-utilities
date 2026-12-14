package com.duckutils.agent.dto;

import java.util.UUID;

/**
 * Tells the other windows of a user to read a chat again; it never carries message text. A null
 * {@code conversationId} means that only the chat list changed.
 */
public record ConversationEvent(String type, UUID conversationId) {

    public static final String CHANGED = "changed";
    public static final String DELETED = "deleted";
}
