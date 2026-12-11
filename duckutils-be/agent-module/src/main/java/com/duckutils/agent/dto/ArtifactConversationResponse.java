package com.duckutils.agent.dto;

import java.time.Instant;
import java.util.UUID;

/** A conversation that uses an artifact, and when it started to. */
public record ArtifactConversationResponse(UUID id, String title, Instant linkedAt) {
}
