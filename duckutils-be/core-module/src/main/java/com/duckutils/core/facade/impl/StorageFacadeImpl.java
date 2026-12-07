package com.duckutils.core.facade.impl;

import com.duckutils.core.facade.StorageFacade;
import com.duckutils.storage.dto.BucketResponse;
import com.duckutils.storage.dto.CreateBucketRequest;
import com.duckutils.storage.dto.FileDownloadResponse;
import com.duckutils.storage.dto.ObjectResponse;
import com.duckutils.storage.dto.PresignedUrlRequest;
import com.duckutils.storage.dto.PresignedUrlResponse;
import com.duckutils.storage.dto.UploadObjectRequest;
import com.duckutils.storage.services.StorageService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class StorageFacadeImpl implements StorageFacade {

    private final StorageService storageService;

    @Override
    public BucketResponse createBucket(CreateBucketRequest request) {
        return storageService.createBucket(request);
    }

    @Override
    public BucketResponse getBucket(UUID bucketId) {
        return storageService.getBucket(bucketId);
    }

    @Override
    public BucketResponse getBucketByName(String name) {
        return storageService.getBucketByName(name);
    }

    @Override
    public List<BucketResponse> listBuckets() {
        return storageService.listBuckets();
    }

    @Override
    public ObjectResponse uploadObject(UploadObjectRequest request, MultipartFile file) throws IOException {
        return storageService.uploadObject(request, file);
    }

    @Override
    public ObjectResponse registerObject(UploadObjectRequest request) {
        return storageService.registerObject(request);
    }

    @Override
    public ObjectResponse getObject(UUID bucketId, String path) {
        return storageService.getObject(bucketId, path);
    }

    @Override
    public List<ObjectResponse> listObjects(UUID bucketId, String prefix) {
        return storageService.listObjects(bucketId, prefix);
    }

    @Override
    public PresignedUrlResponse generatePresignedUrl(PresignedUrlRequest request) {
        return storageService.generatePresignedUrl(request);
    }

    @Override
    public void deleteObject(UUID bucketId, String path) {
        storageService.deleteObject(bucketId, path);
    }

    @Override
    public FileDownloadResponse downloadFile(UUID bucketId, String path) throws IOException {
        return storageService.downloadFile(bucketId, path);
    }
}