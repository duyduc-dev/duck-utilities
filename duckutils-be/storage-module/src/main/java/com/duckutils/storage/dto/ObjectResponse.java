package com.duckutils.storage.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.Map;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ObjectResponse {

    private UUID id;
    private UUID bucketId;
    private String bucketName;
    private String path;
    private String originalFilename;
    private String contentType;
    private Long sizeBytes;
    private String etag;
    private String storageClass;
    private Map<String, String> metadata;
    private Boolean isDeleted;
}