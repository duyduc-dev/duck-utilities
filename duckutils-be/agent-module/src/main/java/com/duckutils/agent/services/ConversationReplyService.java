package com.duckutils.agent.services;

import com.duckutils.agent.dto.ArtifactContextRequest;
import com.duckutils.agent.dto.BrowserResultRequest;
import com.duckutils.agent.dto.ClientToolResultRequest;
import com.duckutils.agent.dto.PreparedReply;
import com.duckutils.agent.dto.ReplyEventSink;

import java.util.List;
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
    default PreparedReply prepare(UUID userId, UUID conversationId, String content, String modelId) {
        return prepare(userId, conversationId, content, modelId, List.of());
    }

    /**
     * As above, and links the given unsent attachments of the user to the new user message, in the order
     * given (at most 5; see {@link ConversationAttachmentService#link}).
     */
    default PreparedReply prepare(
            UUID userId, UUID conversationId, String content, String modelId, List<UUID> attachmentIds) {
        return prepare(userId, conversationId, content, modelId, attachmentIds, null);
    }

    /**
     * As above, and when {@code artifactContext} is given, the message is about that artifact: it is linked to the
     * conversation (fails with "not found" when it is not the user's) and the reply is told which one it is.
     */
    default PreparedReply prepare(
            UUID userId,
            UUID conversationId,
            String content,
            String modelId,
            List<UUID> attachmentIds,
            ArtifactContextRequest artifactContext
    ) {
        return prepare(userId, conversationId, content, modelId, attachmentIds, artifactContext, null);
    }

    /**
     * As above, and {@code clientTools}, when not empty, are tools that a command line client runs for this reply.
     */
    default PreparedReply prepare(
            UUID userId,
            UUID conversationId,
            String content,
            String modelId,
            List<UUID> attachmentIds,
            ArtifactContextRequest artifactContext,
            List<String> clientTools
    ) {
        return prepare(userId, conversationId, content, modelId, attachmentIds, artifactContext, clientTools, false);
    }

    /**
     * As above, and {@code browserConnected} says the user's Duck extension can run browser actions for this reply.
     */
    PreparedReply prepare(
            UUID userId,
            UUID conversationId,
            String content,
            String modelId,
            List<UUID> attachmentIds,
            ArtifactContextRequest artifactContext,
            List<String> clientTools,
            boolean browserConnected
    );

    /**
     * Saves a running reply that is to take the place of {@code messageId}, the last reply of the conversation,
     * and builds the request for the agent from the same user message. The old reply stays until the new one is
     * saved; a new one that fails is removed. Fails like {@code prepare}, and with a conflict when
     * {@code messageId} is not the last reply.
     */
    PreparedReply prepareRegeneration(
            UUID userId,
            UUID conversationId,
            UUID messageId,
            String modelId,
            boolean browserConnected
    );

    /**
     * Passes the result of a client tool to the reply that waits for it. Fails with "not found" when the
     * conversation is not the user's or the message is not a reply of it, and with a conflict when the reply is no
     * longer running.
     */
    void submitToolResult(
            UUID userId,
            UUID conversationId,
            UUID messageId,
            ClientToolResultRequest result
    );

    /**
     * Passes the result of a browser action to the reply that waits for it. Fails like {@link #submitToolResult}.
     */
    void submitBrowserResult(
            UUID userId,
            UUID conversationId,
            UUID messageId,
            BrowserResultRequest result
    );

    /**
     * Streams the reply of {@code reply} on another thread and returns at once. The events go to
     * {@code sink}; the reply is saved even when the client has gone. A reply with client tools is stopped instead,
     * because nothing can run its tools.
     */
    void start(PreparedReply reply, ReplyEventSink sink);

    /** Marks running replies that nothing streams and nothing has written to lately as failed. */
    int failOrphans();
}
