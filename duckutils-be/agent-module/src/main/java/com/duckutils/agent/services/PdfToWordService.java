package com.duckutils.agent.services;

import com.duckutils.agent.dto.PdfToWordResponse;

import java.util.UUID;

public interface PdfToWordService extends AgentTaskService<PdfToWordResponse> {

    /** Where the PDFs and Word files are stored. The agent reads and writes the same buckets. */
    String SOURCE_BUCKET = "pdf-to-word-sources";
    String RESULT_BUCKET = "pdf-to-word-results";

    /** Records a conversion of an already stored source PDF and starts it. */
    PdfToWordResponse createConversion(
            UUID userId,
            UUID id,
            String fileName,
            String sourcePath,
            String sourceLanguage
    );
}
