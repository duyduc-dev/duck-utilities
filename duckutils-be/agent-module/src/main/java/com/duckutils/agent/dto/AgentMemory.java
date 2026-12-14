package com.duckutils.agent.dto;

import java.util.List;

/** What the agent is told about the user; {@code customInstructions} is blank when there are none. */
public record AgentMemory(
        String customInstructions,
        boolean searchChats,
        boolean generateMemory,
        boolean includeSensitive,
        List<MemoryDocument> documents
) {

    /** The text is private: never in a log. */
    @Override
    public String toString() {
        return "AgentMemory[documents=" + documents.size() + "]";
    }
}
