package com.duckutils.agent.services;

import com.duckutils.agent.dto.ArtifactAssetDownload;
import com.duckutils.agent.dto.ArtifactAssetResponse;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.UUID;

/** The images of artifacts. Every call is scoped to the user: another user's artifact or image is "not found". */
public interface ArtifactAssetService {

    /** Largest image, in bytes. */
    long MAX_BYTES = 5L * 1024 * 1024;

    /** How many images one artifact may hold. */
    int MAX_PER_ARTIFACT = 50;

    /**
     * Stores an image for an artifact of the user. Only images are taken (png, jpg, webp, gif), and what the bytes
     * really are is checked, not what the upload says.
     */
    ArtifactAssetResponse upload(UUID userId, UUID artifactId, MultipartFile file) throws IOException;

    ArtifactAssetDownload download(UUID userId, UUID assetId) throws IOException;

    /** Deletes the files of the images of an artifact of the user; the rows go with the artifact. */
    void deleteFilesOf(UUID userId, UUID artifactId);
}
