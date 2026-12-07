package com.duckutils.core.controller;

import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.core.facade.StorageFacade;
import com.duckutils.storage.dto.BucketResponse;
import com.duckutils.storage.dto.CreateBucketRequest;
import com.duckutils.storage.dto.FileDownloadResponse;
import com.duckutils.storage.dto.ObjectResponse;
import com.duckutils.storage.dto.PresignedUrlRequest;
import com.duckutils.storage.dto.PresignedUrlResponse;
import com.duckutils.storage.dto.UploadObjectRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/storage")
@RequiredArgsConstructor
public class StorageController {

    private final StorageFacade storageFacade;

    // Bucket endpoints
    @PostMapping("/buckets")
    public ResponseEntity<ResponseDto<BucketResponse>> createBucket(
            @Valid @RequestBody CreateBucketRequest request) {
        BucketResponse response = storageFacade.createBucket(request);
        return ResponseEntity.ok(ResponseDto.success(response));
    }

    @GetMapping("/buckets")
    public ResponseEntity<ResponseDto<List<BucketResponse>>> listBuckets() {
        List<BucketResponse> response = storageFacade.listBuckets();
        return ResponseEntity.ok(ResponseDto.success(response));
    }

    @GetMapping("/buckets/{bucketId}")
    public ResponseEntity<ResponseDto<BucketResponse>> getBucket(
            @PathVariable UUID bucketId) {
        BucketResponse response = storageFacade.getBucket(bucketId);
        return ResponseEntity.ok(ResponseDto.success(response));
    }

    @GetMapping("/buckets/name/{name}")
    public ResponseEntity<ResponseDto<BucketResponse>> getBucketByName(
            @PathVariable String name) {
        BucketResponse response = storageFacade.getBucketByName(name);
        return ResponseEntity.ok(ResponseDto.success(response));
    }

    // Object endpoints
    @PostMapping(value = "/objects", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ResponseDto<ObjectResponse>> uploadObject(
            @RequestPart("request") @Valid UploadObjectRequest request,
            @RequestPart("file") MultipartFile file) throws IOException {
        ObjectResponse response = storageFacade.uploadObject(request, file);
        return ResponseEntity.ok(ResponseDto.success(response));
    }

    @PostMapping("/objects/register")
    public ResponseEntity<ResponseDto<ObjectResponse>> registerObject(
            @Valid @RequestBody UploadObjectRequest request) {
        ObjectResponse response = storageFacade.registerObject(request);
        return ResponseEntity.ok(ResponseDto.success(response));
    }

    @GetMapping("/buckets/{bucketId}/objects")
    public ResponseEntity<ResponseDto<List<ObjectResponse>>> listObjects(
            @PathVariable UUID bucketId,
            @RequestParam(required = false) String prefix) {
        List<ObjectResponse> response = storageFacade.listObjects(bucketId, prefix);
        return ResponseEntity.ok(ResponseDto.success(response));
    }

    @GetMapping("/buckets/{bucketId}/objects/{path}")
    public ResponseEntity<ResponseDto<ObjectResponse>> getObject(
            @PathVariable UUID bucketId,
            @PathVariable String path) {
        ObjectResponse response = storageFacade.getObject(bucketId, path);
        return ResponseEntity.ok(ResponseDto.success(response));
    }

    @PostMapping("/presigned-url")
    public ResponseEntity<ResponseDto<PresignedUrlResponse>> generatePresignedUrl(
            @Valid @RequestBody PresignedUrlRequest request) {
        PresignedUrlResponse response = storageFacade.generatePresignedUrl(request);
        return ResponseEntity.ok(ResponseDto.success(response));
    }

    @DeleteMapping("/buckets/{bucketId}/objects/{path}")
    public ResponseEntity<ResponseDto<Void>> deleteObject(
            @PathVariable UUID bucketId,
            @PathVariable String path) {
        storageFacade.deleteObject(bucketId, path);
        return ResponseEntity.ok(ResponseDto.success(null));
    }

    @GetMapping("/buckets/{bucketId}/objects/{path}/download")
    public ResponseEntity<ResponseDto<FileDownloadResponse>> downloadFile(
            @PathVariable UUID bucketId,
            @PathVariable String path) throws IOException {
        FileDownloadResponse response = storageFacade.downloadFile(bucketId, path);
        return ResponseEntity.ok(ResponseDto.success(response));
    }
}