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
public class FileDownloadResponse {

    private UUID objectId;
    private String originalFilename;
    private String contentType;
    private Long sizeBytes;
    private byte[] content;
}