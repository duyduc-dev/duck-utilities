package com.duckutils.core.facade;

import com.duckutils.storage.dto.BucketResponse;
import com.duckutils.storage.dto.CreateBucketRequest;
import com.duckutils.storage.dto.FileDownloadResponse;
import com.duckutils.storage.dto.ObjectResponse;
import com.duckutils.storage.dto.PresignedUrlRequest;
import com.duckutils.storage.dto.PresignedUrlResponse;
import com.duckutils.storage.dto.UploadObjectRequest;

import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

public interface StorageFacade {
    BucketResponse createBucket(CreateBucketRequest request);
    BucketResponse getBucket(UUID bucketId);
    BucketResponse getBucketByName(String name);
    List<BucketResponse> listBuckets();

    ObjectResponse uploadObject(UploadObjectRequest request, MultipartFile file) throws IOException;
    ObjectResponse registerObject(UploadObjectRequest request);
    ObjectResponse getObject(UUID bucketId, String path);
    List<ObjectResponse> listObjects(UUID bucketId, String prefix);

    PresignedUrlResponse generatePresignedUrl(PresignedUrlRequest request);
    void deleteObject(UUID bucketId, String path);
    FileDownloadResponse downloadFile(UUID bucketId, String path) throws IOException;
}