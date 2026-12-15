package com.duckutils.agent.dto;

import java.util.List;
import java.util.UUID;

/**
 * What the agent needs for one reply. {@code runId} is the assistant message id; {@code modelId} is
 * null for the agent's default; {@code messages} ends with the new user message; {@code artifacts} are the
 * documents of the conversation; {@code clientTools} are the tools a command line client runs, empty for the web;
 * {@code memory} is null when none is to be used; {@code browserConnected} is true when the user's Duck extension
 * can run browser actions for this reply.
 */
public record AgentReplyRequest(
        UUID userId,
        UUID runId,
        String modelId,
        List<AgentChatMessage> messages,
        ReplyArtifacts artifacts,
        List<String> clientTools,
        AgentMemory memory,
        boolean browserConnected
) {

    public AgentReplyRequest(
            UUID userId,
            UUID runId,
            String modelId,
            List<AgentChatMessage> messages,
            ReplyArtifacts artifacts,
            List<String> clientTools,
            AgentMemory memory
    ) {
        this(userId, runId, modelId, messages, artifacts, clientTools, memory, false);
    }

    public AgentReplyRequest(UUID userId, UUID runId, String modelId, List<AgentChatMessage> messages) {
        this(userId, runId, modelId, messages, ReplyArtifacts.NONE);
    }

    public AgentReplyRequest(
            UUID userId,
            UUID runId,
            String modelId,
            List<AgentChatMessage> messages,
            ReplyArtifacts artifacts
    ) {
        this(userId, runId, modelId, messages, artifacts, List.of());
    }

    public AgentReplyRequest(
            UUID userId,
            UUID runId,
            String modelId,
            List<AgentChatMessage> messages,
            ReplyArtifacts artifacts,
            List<String> clientTools
    ) {
        this(userId, runId, modelId, messages, artifacts, clientTools, null);
    }
}
