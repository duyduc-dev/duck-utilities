package com.duckutils.agentgateway.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.Map;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PdfTranslationRequest {

    private String threadId;

    // Local mode: provide localPath directly
    private String localPath;

    // S3 mode: provide bucket + path
    private String sourceBucket;
    private String sourcePath;
    private String sourceLanguage;
    private String targetLanguage;
    private String targetBucket;
    private String targetPath;
    private Map<String, Object> options;
}