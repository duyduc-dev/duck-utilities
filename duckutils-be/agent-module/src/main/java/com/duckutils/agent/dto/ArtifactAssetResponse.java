package com.duckutils.agent.dto;

import java.util.UUID;

/** An image uploaded into an artifact. The document refers to it as {@code asset:{id}}. */
public record ArtifactAssetResponse(UUID id, String fileName, String contentType, long sizeBytes) {
}
