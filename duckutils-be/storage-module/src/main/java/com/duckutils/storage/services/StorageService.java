package com.duckutils.storage.services;

import com.duckutils.common.exceptions.ResourceAlreadyExistsException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.duckutils.storage.dto.BucketResponse;
import com.duckutils.storage.dto.CreateBucketRequest;
import com.duckutils.storage.dto.FileDownloadResponse;
import com.duckutils.storage.dto.ObjectResponse;
import com.duckutils.storage.dto.PresignedUrlRequest;
import com.duckutils.storage.dto.PresignedUrlResponse;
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
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.*;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.PutObjectPresignRequest;

import java.io.IOException;
import java.net.URL;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class StorageService {

    private final StorageBucketRepository bucketRepository;
    private final StorageObjectRepository objectRepository;

    @Value("${storage.s3.endpoint}")
    private String s3Endpoint;

    @Value("${storage.s3.region}")
    private String s3Region;

    @Value("${storage.s3.access-key}")
    private String s3AccessKey;

    @Value("${storage.s3.secret-key}")
    private String s3SecretKey;

    @Value("${storage.s3.force-path-style:true}")
    private boolean forcePathStyle;

    private S3Client s3Client() {
        return S3Client.builder()
                .endpointOverride(java.net.URI.create(s3Endpoint))
                .region(Region.of(s3Region))
                .credentialsProvider(StaticCredentialsProvider.create(
                        AwsBasicCredentials.create(s3AccessKey, s3SecretKey)))
                .forcePathStyle(forcePathStyle)
                .build();
    }

    private S3Presigner s3Presigner() {
        return S3Presigner.builder()
                .endpointOverride(java.net.URI.create(s3Endpoint))
                .region(Region.of(s3Region))
                .credentialsProvider(StaticCredentialsProvider.create(
                        AwsBasicCredentials.create(s3AccessKey, s3SecretKey)))
                .serviceConfiguration(software.amazon.awssdk.services.s3.S3Configuration.builder()
                        .pathStyleAccessEnabled(forcePathStyle)
                        .build())
                .build();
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
                .region(request.getRegion() != null ? request.getRegion() : s3Region)
                .isPublic(request.getIsPublic() != null ? request.getIsPublic() : false)
                .isActive(true)
                .maxSizeBytes(request.getMaxSizeBytes())
                .build();

        bucket = bucketRepository.save(bucket);

        // Create bucket in S3
        try (S3Client client = s3Client()) {
            client.createBucket(software.amazon.awssdk.services.s3.model.CreateBucketRequest.builder()
                    .bucket(request.getName()).build());
        } catch (S3Exception e) {
            log.warn("Failed to create bucket in S3: {}", e.getMessage());
            // Continue anyway - bucket might already exist
        }

        return mapToBucketResponse(bucket);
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

    @Transactional
    public ObjectResponse uploadObject(UploadObjectRequest request, MultipartFile file) throws IOException {
        StorageBucket bucket = bucketRepository.findById(request.getBucketId())
                .orElseThrow(() -> new ResourceNotFoundException("Bucket not found: " + request.getBucketId()));

        // Upload to S3
        String s3Key = request.getPath();
        try (S3Client client = s3Client()) {
            PutObjectRequest putRequest = PutObjectRequest.builder()
                    .bucket(bucket.getName())
                    .key(s3Key)
                    .contentType(request.getContentType())
                    .metadata(request.getMetadata())
                    .build();

            client.putObject(putRequest, RequestBody.fromBytes(file.getBytes()));
        }

        // Save metadata to DB
        StorageObject object = StorageObject.builder()
                .bucket(bucket)
                .path(request.getPath())
                .originalFilename(request.getOriginalFilename())
                .contentType(request.getContentType())
                .sizeBytes(request.getSizeBytes())
                .etag(request.getEtag())
                .storageClass(request.getStorageClass())
                .metadata(convertMetadataToJson(request.getMetadata()))
                .isDeleted(false)
                .build();

        object = objectRepository.save(object);

        // Update bucket stats
        updateBucketStats(bucket.getId());

        return mapToObjectResponse(object);
    }

    @Transactional
    public ObjectResponse registerObject(UploadObjectRequest request) {
        StorageBucket bucket = bucketRepository.findById(request.getBucketId())
                .orElseThrow(() -> new ResourceNotFoundException("Bucket not found: " + request.getBucketId()));

        StorageObject object = StorageObject.builder()
                .bucket(bucket)
                .path(request.getPath())
                .originalFilename(request.getOriginalFilename())
                .contentType(request.getContentType())
                .sizeBytes(request.getSizeBytes())
                .etag(request.getEtag())
                .storageClass(request.getStorageClass())
                .metadata(convertMetadataToJson(request.getMetadata()))
                .isDeleted(false)
                .build();

        object = objectRepository.save(object);
        updateBucketStats(bucket.getId());

        return mapToObjectResponse(object);
    }

    public ObjectResponse getObject(UUID bucketId, String path) {
        StorageObject object = objectRepository.findByBucketAndPath(
                        bucketRepository.findById(bucketId).orElseThrow(), path)
                .orElseThrow(() -> new ResourceNotFoundException("Object not found: " + path));

        if (object.getIsDeleted()) {
            throw new ResourceNotFoundException("Object not found: " + path);
        }

        return mapToObjectResponse(object);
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

    public PresignedUrlResponse generatePresignedUrl(PresignedUrlRequest request) {
        StorageBucket bucket = bucketRepository.findById(request.getBucketId())
                .orElseThrow(() -> new ResourceNotFoundException("Bucket not found: " + request.getBucketId()));

        String httpMethod = request.getHttpMethod() != null ? request.getHttpMethod() : "GET";
        int expiresIn = request.getExpiresInMinutes() != null ? request.getExpiresInMinutes() : 60;

        try (S3Presigner presigner = s3Presigner()) {
            URL url;
            if ("PUT".equalsIgnoreCase(httpMethod)) {
                PutObjectPresignRequest presignRequest = PutObjectPresignRequest.builder()
                        .signatureDuration(Duration.ofMinutes(expiresIn))
                        .putObjectRequest(PutObjectRequest.builder()
                                .bucket(bucket.getName())
                                .key(request.getPath())
                                .build())
                        .build();
                url = presigner.presignPutObject(presignRequest).url();
            } else {
                GetObjectPresignRequest presignRequest = GetObjectPresignRequest.builder()
                        .signatureDuration(Duration.ofMinutes(expiresIn))
                        .getObjectRequest(GetObjectRequest.builder()
                                .bucket(bucket.getName())
                                .key(request.getPath())
                                .build())
                        .build();
                url = presigner.presignGetObject(presignRequest).url();
            }

            return PresignedUrlResponse.builder()
                    .url(url.toString())
                    .httpMethod(httpMethod)
                    .expiresAt(Instant.now().plusSeconds(expiresIn * 60L).toEpochMilli())
                    .build();
        }
    }

    @Transactional
    public void deleteObject(UUID bucketId, String path) {
        StorageObject object = objectRepository.findByBucketAndPath(
                        bucketRepository.findById(bucketId).orElseThrow(), path)
                .orElseThrow(() -> new ResourceNotFoundException("Object not found: " + path));

        // Soft delete in DB
        object.setIsDeleted(true);
        object.setDeletedAt(Instant.now());
        objectRepository.save(object);

        // Delete from S3
        StorageBucket bucket = bucketRepository.findById(bucketId).orElseThrow();
        try (S3Client client = s3Client()) {
            client.deleteObject(DeleteObjectRequest.builder()
                    .bucket(bucket.getName())
                    .key(path)
                    .build());
        }

        updateBucketStats(bucketId);
    }

    @Transactional
    public FileDownloadResponse downloadFile(UUID bucketId, String path) throws IOException {
        StorageObject object = objectRepository.findByBucketAndPath(
                        bucketRepository.findById(bucketId).orElseThrow(), path)
                .orElseThrow(() -> new ResourceNotFoundException("Object not found: " + path));

        if (object.getIsDeleted()) {
            throw new ResourceNotFoundException("Object not found: " + path);
        }

        StorageBucket bucket = bucketRepository.findById(bucketId).orElseThrow();

        byte[] content;
        try (S3Client client = s3Client()) {
            GetObjectRequest getRequest = GetObjectRequest.builder()
                    .bucket(bucket.getName())
                    .key(path)
                    .build();
            content = client.getObject(getRequest).readAllBytes();
        }

        return FileDownloadResponse.builder()
                .objectId(object.getId())
                .originalFilename(object.getOriginalFilename())
                .contentType(object.getContentType())
                .sizeBytes(object.getSizeBytes())
                .content(content)
                .build();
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