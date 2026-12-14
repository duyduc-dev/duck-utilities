package com.duckutils.agent.dto;

import com.duckutils.agent.entities.UserMemoryVersion;

import java.time.Instant;
import java.util.UUID;

/** An earlier text of a document. */
public record MemoryVersion(
        UUID versionId,
        String category,
        String title,
        String description,
        String content,
        Instant replacedAt
) {

    public static MemoryVersion from(UserMemoryVersion version) {
        return new MemoryVersion(version.getId(), version.getCategory(), version.getTitle(), version.getDescription(),
                version.getContent(), version.getReplacedAt());
    }

    /** The text is private: never in a log. */
    @Override
    public String toString() {
        return "MemoryVersion[versionId=" + versionId + "]";
    }
}
