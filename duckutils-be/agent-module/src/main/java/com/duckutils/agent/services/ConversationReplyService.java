package com.duckutils.agent.services;

import com.duckutils.agent.dto.PreparedReply;
import com.duckutils.agent.dto.ReplyEventSink;

import java.util.UUID;

/** Sending a message to a conversation and streaming the reply. */
public interface ConversationReplyService {

    /**
     * Saves the user message and an empty running assistant message, and builds the request for the
     * agent. Fails with "not found" for another user's conversation and with a conflict while a
     * reply is already running.
     *
     * @param modelId a model of the agent's catalog; blank for the agent's default
     */
    PreparedReply prepare(UUID userId, UUID conversationId, String content, String modelId);

    /**
     * Streams the reply of {@code reply} on another thread and returns at once. The events go to
     * {@code sink}; the reply is saved even when the client has gone.
     */
    void start(PreparedReply reply, ReplyEventSink sink);

    /** Marks running replies that nothing streams and nothing has written to lately as failed. */
    int failOrphans();
}
