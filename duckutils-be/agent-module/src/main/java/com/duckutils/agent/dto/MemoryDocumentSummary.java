package com.duckutils.agent.dto;

import com.duckutils.agent.entities.UserMemory;
import java.time.Instant;
import java.util.UUID;

public record MemoryDocumentSummary(UUID id, String category, String title, String description, Instant updatedAt) {

    public static MemoryDocumentSummary from(UserMemory memory) {
        return new MemoryDocumentSummary(memory.getId(), memory.getCategory(), memory.getTitle(),
                memory.getDescription(), memory.getUpdatedAt());
    }

    /** The text is private: never in a log. */
    @Override
    public String toString() {
        return "MemoryDocumentSummary[id=" + id + "]";
    }
}
