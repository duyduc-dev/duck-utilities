package com.duckutils.agent.dto;

import java.util.List;
import java.util.Map;

/** What the agent answers to an edit by instruction. */
public record MemoryEditResult(List<Map<String, Object>> operations, long inputTokens, long outputTokens) {

    /** The text is private: never in a log. */
    @Override
    public String toString() {
        return "MemoryEditResult[operations=" + operations.size() + "]";
    }
}
