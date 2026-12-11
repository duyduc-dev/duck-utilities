package com.duckutils.agent.services.impl;

import com.duckutils.agent.dto.ArtifactAssetDownload;
import com.duckutils.agent.dto.ArtifactAssetResponse;
import com.duckutils.agent.entities.AgentArtifactAsset;
import com.duckutils.agent.enums.AttachmentKind;
import com.duckutils.agent.repositories.AgentArtifactAssetRepository;
import com.duckutils.agent.repositories.AgentArtifactRepository;
import com.duckutils.agent.services.ArtifactAssetService;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ResourceAlreadyExistsException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.duckutils.storage.dto.CreateBucketRequest;
import com.duckutils.storage.dto.UploadObjectRequest;
import com.duckutils.storage.services.StorageService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.UUID;

/**
 * The asset rows hold the metadata of each image; the storage module only keeps the bytes, in the
 * {@link #BUCKET} bucket under the row's {@code storagePath}.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class ArtifactAssetServiceImpl implements ArtifactAssetService {

    static final String BUCKET = "artifact-assets";

    private final AgentArtifactAssetRepository assets;
    private final AgentArtifactRepository artifacts;
    private final StorageService storage;
    private final TransactionTemplate transaction;

    private volatile UUID bucketId;

    @Override
    public ArtifactAssetResponse upload(UUID userId, UUID artifactId, MultipartFile file) throws IOException {
        artifacts.findByIdAndUserId(artifactId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Artifact not found"));
        if (file == null || file.isEmpty()) {
            throw badRequest("file: is empty");
        }
        if (file.getSize() > MAX_BYTES) {
            throw badRequest("file: larger than " + (MAX_BYTES / 1024 / 1024) + " MB");
        }
        if (assets.countByArtifactId(artifactId) >= MAX_PER_ARTIFACT) {
            throw badRequest("file: a document holds at most " + MAX_PER_ARTIFACT + " images");
        }

        String fileName = AttachmentContent.cleanName(file.getOriginalFilename());
        AttachmentContent.Detected detected = AttachmentContent.inspect(fileName, file.getBytes());
        if (detected.kind() != AttachmentKind.IMAGE) {
            throw badRequest("file: only images can be put in a document (png, jpg, webp, gif)");
        }
        UUID bucket = bucketId(); // outside the transaction: a lost race on creating it must not poison it

        UUID id = UUID.randomUUID();
        String path = id + "." + detected.extension();
        UploadObjectRequest upload = UploadObjectRequest.builder()
                .bucketId(bucket)
                .path(path)
                .originalFilename(fileName)
                .contentType(detected.contentType())
                .sizeBytes(file.getSize())
                .build();
        AgentArtifactAsset asset = new AgentArtifactAsset();
        asset.setId(id);
        asset.setArtifactId(artifactId);
        asset.setUserId(userId);
        asset.setFileName(fileName);
        asset.setContentType(detected.contentType());
        asset.setSizeBytes(file.getSize());
        asset.setStoragePath(path);
        try {
            transaction.executeWithoutResult(status -> {
                try {
                    storage.uploadObject(upload, file);
                } catch (IOException e) {
                    throw new UncheckedIOException(e);
                }
                assets.saveAndFlush(asset);
            });
        } catch (UncheckedIOException e) {
            throw e.getCause();
        }
        return new ArtifactAssetResponse(id, fileName, detected.contentType(), file.getSize());
    }

    @Override
    public ArtifactAssetDownload download(UUID userId, UUID assetId) throws IOException {
        AgentArtifactAsset asset = assets.findByIdAndUserId(assetId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Image not found"));
        byte[] content = storage.downloadFile(bucketId(), asset.getStoragePath()).getContent();
        return new ArtifactAssetDownload(asset.getFileName(), asset.getContentType(), content);
    }

    @Override
    public void deleteFilesOf(UUID userId, UUID artifactId) {
        artifacts.findByIdAndUserId(artifactId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Artifact not found"));
        for (AgentArtifactAsset asset : assets.findByArtifactId(artifactId)) {
            try {
                storage.deleteObject(bucketId(), asset.getStoragePath());
            } catch (ResourceNotFoundException alreadyGone) {
                // nothing to do
            } catch (RuntimeException e) {
                // the document is deleted all the same: a file left behind is only wasted space
                log.warn("Could not remove the image file {}: {}", asset.getStoragePath(), e.getMessage());
            }
        }
    }

    /** The id of the bucket, which is created the first time. */
    private UUID bucketId() {
        UUID known = bucketId;
        if (known != null) {
            return known;
        }
        UUID id;
        try {
            id = storage.getBucketByName(BUCKET).getId();
        } catch (ResourceNotFoundException missing) {
            try {
                id = storage.createBucket(CreateBucketRequest.builder().name(BUCKET).build()).getId();
            } catch (ResourceAlreadyExistsException | DataIntegrityViolationException createdMeanwhile) {
                id = storage.getBucketByName(BUCKET).getId();
            }
        }
        bucketId = id;
        return id;
    }

    private static ApiException badRequest(String message) {
        return new ApiException(ResponseStatus.BAD_REQUEST, message);
    }
}
