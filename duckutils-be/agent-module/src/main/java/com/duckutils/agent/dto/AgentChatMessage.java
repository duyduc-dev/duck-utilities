package com.duckutils.agent.dto;

import com.duckutils.agent.enums.MessageRole;

/** One message of the history that is sent to the agent. */
public record AgentChatMessage(MessageRole role, String content) {
}
