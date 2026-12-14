package com.duckutils.agent.services;

import com.duckutils.agent.dto.ConversationEventSink;

import java.util.UUID;

/**
 * Sends chat changes to the windows of a user that are listening on this instance. Publishing inside a
 * transaction waits for its commit, and it never waits for a client.
 */
public interface ConversationEventService {

    /**
     * Adds a window of the user; running the result removes it again. {@code countsAsOnline} is false for a window
     * that is not the user's own, such as an admin signed in as the user.
     */
    Runnable subscribe(UUID userId, ConversationEventSink sink, boolean countsAsOnline);

    /** Whether the user has a counting window on this instance, or closed their last one a moment ago. */
    boolean isOnline(UUID userId);

    /** A chat was created or changed; a null {@code conversationId} means only the chat list did. */
    void changed(UUID userId, UUID conversationId);

    void deleted(UUID userId, UUID conversationId);

    /** Writes a keepalive to every window. */
    void keepalive();
}
