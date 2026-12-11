package com.duckutils.agent.dto;

import java.time.Instant;
import java.util.UUID;

/** An artifact the assistant may read and edit in a reply. {@code contentText} is only set for the focused one. */
public record ReplyArtifact(
        UUID id,
        String title,
        int version,
        Instant updatedAt,
        String contentText
) {
}
