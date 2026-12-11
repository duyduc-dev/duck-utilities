package com.duckutils.agent.dto;

import java.util.List;
import java.util.UUID;

/**
 * The artifacts of a reply: the ones linked to the conversation (the only ones the assistant may touch), the one the
 * message is about, and the passage selected in it.
 */
public record ReplyArtifacts(
        List<ReplyArtifact> items,
        UUID focusedId,
        String selection
) {

    public static final ReplyArtifacts NONE = new ReplyArtifacts(List.of(), null, null);
}
