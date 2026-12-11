package com.duckutils.agent.dto;

/** The bytes of an image of an artifact. */
public record ArtifactAssetDownload(String fileName, String contentType, byte[] content) {
}
