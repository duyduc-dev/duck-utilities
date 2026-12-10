package com.duckutils.agent.dto;

import com.duckutils.agent.enums.MessageRole;

import java.util.List;

/** One message of the history that is sent to the agent; only user messages can have attachments. */
public record AgentChatMessage(MessageRole role, String content, List<AgentAttachment> attachments) {

    public AgentChatMessage {
        attachments = attachments == null ? List.of() : List.copyOf(attachments);
    }

    public AgentChatMessage(MessageRole role, String content) {
        this(role, content, List.of());
    }
}
