package com.duckutils.storage.services;

import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ResourceAlreadyExistsException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.duckutils.storage.dto.BucketResponse;
import com.duckutils.storage.dto.CreateBucketRequest;
import com.duckutils.storage.dto.FileDownloadResponse;
import com.duckutils.storage.dto.ObjectResponse;
import com.duckutils.storage.dto.UploadObjectRequest;
import com.duckutils.storage.entities.StorageBucket;
import com.duckutils.storage.entities.StorageObject;
import com.duckutils.storage.repositories.StorageBucketRepository;
import com.duckutils.storage.repositories.StorageObjectRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Keeps file records in the database and file contents in a folder:
 * {storage.root-path}/{bucket id}/{object path}.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class StorageService {

    private final StorageBucketRepository bucketRepository;
    private final StorageObjectRepository objectRepository;

    @Value("${storage.root-path}")
    private String rootPath;

    /** Where an object's content lives. Refuses paths that leave the bucket's folder. */
    private Path filePath(UUID bucketId, String path) {
        Path folder = Path.of(rootPath).toAbsolutePath().normalize().resolve(bucketId.toString());
        Path file = folder.resolve(path).normalize();
        if (!file.startsWith(folder) || file.equals(folder)) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, "Invalid file path: " + path);
        }
        return file;
    }

    @Transactional
    public BucketResponse createBucket(CreateBucketRequest request) {
        if (bucketRepository.existsByName(request.getName())) {
            throw new ResourceAlreadyExistsException("Bucket already exists: " + request.getName());
        }

        StorageBucket bucket = StorageBucket.builder()
                .name(request.getName())
                .displayName(request.getDisplayName())
                .description(request.getDescription())
                .region(request.getRegion() != null ? request.getRegion() : "local")
                .isPublic(request.getIsPublic() != null ? request.getIsPublic() : false)
                .isActive(true)
                .maxSizeBytes(request.getMaxSizeBytes())
                .build();

        return mapToBucketResponse(bucketRepository.save(bucket));
    }

    public BucketResponse getBucket(UUID bucketId) {
        StorageBucket bucket = bucketRepository.findById(bucketId)
                .orElseThrow(() -> new ResourceNotFoundException("Bucket not found: " + bucketId));
        return mapToBucketResponse(bucket);
    }

    public BucketResponse getBucketByName(String name) {
        StorageBucket bucket = bucketRepository.findByName(name)
                .orElseThrow(() -> new ResourceNotFoundException("Bucket not found: " + name));
        return mapToBucketResponse(bucket);
    }

    public List<BucketResponse> listBuckets() {
        return bucketRepository.findAll().stream()
                .map(this::mapToBucketResponse)
                .collect(Collectors.toList());
    }

    @Transactional(rollbackFor = IOException.class)
    public ObjectResponse uploadObject(UploadObjectRequest request, MultipartFile file) throws IOException {
        StorageBucket bucket = bucketRepository.findById(request.getBucketId())
                .orElseThrow(() -> new ResourceNotFoundException("Bucket not found: " + request.getBucketId()));
        Path target = filePath(bucket.getId(), request.getPath());

        StorageObject object = StorageObject.builder()
                .bucket(bucket)
                .path(request.getPath())
                .originalFilename(request.getOriginalFilename())
                .contentType(request.getContentType())
                .sizeBytes(file.getSize())
                .etag(request.getEtag())
                .storageClass(request.getStorageClass())
                .metadata(convertMetadataToJson(request.getMetadata()))
                .isDeleted(false)
                .build();

        // Record first: a path that is already taken fails here, before its file is touched
        object = objectRepository.saveAndFlush(object);

        Files.createDirectories(target.getParent());
        try (InputStream content = file.getInputStream()) {
            Files.copy(content, target, StandardCopyOption.REPLACE_EXISTING);
        }

        updateBucketStats(bucket.getId());

        return mapToObjectResponse(object);
    }

    public ObjectResponse getObject(UUID bucketId, String path) {
        return mapToObjectResponse(findObject(bucketId, path));
    }

    public List<ObjectResponse> listObjects(UUID bucketId, String prefix) {
        if (prefix != null && !prefix.isEmpty()) {
            return objectRepository.findByBucketIdAndPathPrefix(bucketId, prefix).stream()
                    .map(this::mapToObjectResponse)
                    .collect(Collectors.toList());
        }
        return objectRepository.findByBucketIdAndIsDeletedFalse(bucketId).stream()
                .map(this::mapToObjectResponse)
                .collect(Collectors.toList());
    }

    @Transactional
    public void deleteObject(UUID bucketId, String path) {
        StorageObject object = findObject(bucketId, path);

        // Soft delete in DB
        object.setIsDeleted(true);
        object.setDeletedAt(Instant.now());
        objectRepository.save(object);

        try {
            Files.deleteIfExists(filePath(bucketId, path));
        } catch (IOException e) {
            throw new UncheckedIOException("Could not delete file: " + path, e);
        }

        updateBucketStats(bucketId);
    }

    @Transactional(readOnly = true)
    public FileDownloadResponse downloadFile(UUID bucketId, String path) throws IOException {
        StorageObject object = findObject(bucketId, path);

        Path file = filePath(bucketId, path);
        if (!Files.isRegularFile(file)) {
            log.warn("File missing on disk: {}", file);
            throw new ResourceNotFoundException("Object not found: " + path);
        }

        return FileDownloadResponse.builder()
                .objectId(object.getId())
                .originalFilename(object.getOriginalFilename())
                .contentType(object.getContentType())
                .sizeBytes(object.getSizeBytes())
                .content(Files.readAllBytes(file))
                .build();
    }

    private StorageObject findObject(UUID bucketId, String path) {
        StorageBucket bucket = bucketRepository.findById(bucketId)
                .orElseThrow(() -> new ResourceNotFoundException("Bucket not found: " + bucketId));
        return objectRepository.findByBucketAndPath(bucket, path)
                .filter(object -> !object.getIsDeleted())
                .orElseThrow(() -> new ResourceNotFoundException("Object not found: " + path));
    }

    private void updateBucketStats(UUID bucketId) {
        Long count = objectRepository.countByBucketIdAndNotDeleted(bucketId);
        Long size = objectRepository.sumSizeByBucketId(bucketId);

        bucketRepository.findById(bucketId).ifPresent(bucket -> {
            bucket.setObjectCount(count != null ? count : 0L);
            bucket.setCurrentSizeBytes(size != null ? size : 0L);
            bucketRepository.save(bucket);
        });
    }

    private BucketResponse mapToBucketResponse(StorageBucket bucket) {
        return BucketResponse.builder()
                .id(bucket.getId())
                .name(bucket.getName())
                .displayName(bucket.getDisplayName())
                .description(bucket.getDescription())
                .region(bucket.getRegion())
                .isPublic(bucket.getIsPublic())
                .isActive(bucket.getIsActive())
                .maxSizeBytes(bucket.getMaxSizeBytes())
                .currentSizeBytes(bucket.getCurrentSizeBytes())
                .objectCount(bucket.getObjectCount())
                .build();
    }

    private ObjectResponse mapToObjectResponse(StorageObject object) {
        return ObjectResponse.builder()
                .id(object.getId())
                .bucketId(object.getBucket().getId())
                .bucketName(object.getBucket().getName())
                .path(object.getPath())
                .originalFilename(object.getOriginalFilename())
                .contentType(object.getContentType())
                .sizeBytes(object.getSizeBytes())
                .etag(object.getEtag())
                .storageClass(object.getStorageClass())
                .metadata(parseMetadataJson(object.getMetadata()))
                .isDeleted(object.getIsDeleted())
                .build();
    }

    private String convertMetadataToJson(Map<String, String> metadata) {
        if (metadata == null || metadata.isEmpty()) {
            return "{}";
        }
        return metadata.entrySet().stream()
                .map(e -> "\"" + e.getKey() + "\":\"" + e.getValue() + "\"")
                .collect(Collectors.joining(",", "{", "}"));
    }

    @SuppressWarnings("unchecked")
    private Map<String, String> parseMetadataJson(String json) {
        if (json == null || json.isEmpty() || "{}".equals(json)) {
            return Map.of();
        }
        // Simple parsing - in production use Jackson
        return Map.of();
    }
}
