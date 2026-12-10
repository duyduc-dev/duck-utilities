package com.duckutils.agent.dto;

import java.util.List;
import java.util.UUID;

/**
 * What the agent needs for one reply. {@code runId} is the assistant message id; {@code modelId} is
 * null for the agent's default; {@code messages} ends with the new user message.
 */
public record AgentReplyRequest(UUID userId, UUID runId, String modelId, List<AgentChatMessage> messages) {
}
