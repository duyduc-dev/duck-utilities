package com.duckutils.agent.dto;

import com.duckutils.agent.entities.UserMemory;
import java.time.Instant;
import java.util.UUID;

public record MemoryDocument(
        UUID id,
        String category,
        String title,
        String description,
        String content,
        Instant updatedAt
) {

    public static MemoryDocument from(UserMemory memory) {
        return new MemoryDocument(memory.getId(), memory.getCategory(), memory.getTitle(), memory.getDescription(),
                memory.getContent(), memory.getUpdatedAt());
    }

    /** The text is private: never in a log. */
    @Override
    public String toString() {
        return "MemoryDocument[id=" + id + "]";
    }
}
