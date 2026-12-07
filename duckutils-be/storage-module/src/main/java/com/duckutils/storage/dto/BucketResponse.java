package com.duckutils.storage.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class BucketResponse {

    private UUID id;
    private String name;
    private String displayName;
    private String description;
    private String region;
    private Boolean isPublic;
    private Boolean isActive;
    private Long maxSizeBytes;
    private Long currentSizeBytes;
    private Long objectCount;
}