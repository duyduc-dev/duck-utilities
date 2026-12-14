package com.duckutils.agent.dto;

/** Body and answer of the memory settings. */
public record MemorySettings(
        String customInstructions,
        Boolean searchChats,
        Boolean generateMemory,
        Boolean includeSensitive
) {

    /** The text is private: never in a log. */
    @Override
    public String toString() {
        return "MemorySettings[searchChats=" + searchChats + ", generateMemory=" + generateMemory
                + ", includeSensitive=" + includeSensitive + "]";
    }
}
