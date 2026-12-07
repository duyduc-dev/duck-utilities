package com.duckutils.storage.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CreateBucketRequest {

    @NotBlank
    @Size(max = 100)
    private String name;

    @Size(max = 200)
    private String displayName;

    @Size(max = 500)
    private String description;

    @Size(max = 50)
    private String region;

    private Boolean isPublic;

    private Long maxSizeBytes;
}