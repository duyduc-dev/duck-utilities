package com.duckutils.storage.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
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
public class UploadObjectRequest {

    @NotNull
    private UUID bucketId;

    @NotBlank
    @Size(max = 1024)
    private String path;

    @NotBlank
    private String originalFilename;

    private String contentType;

    @NotNull
    private Long sizeBytes;

    private String etag;

    private String storageClass;

    private Map<String, String> metadata;
}