package com.duckutils.agent.services;

import com.duckutils.agent.dto.PdfTranslationResponse;

import java.util.UUID;

public interface PdfTranslationService extends AgentTaskService<PdfTranslationResponse> {

    /** Where the source and translated PDFs are stored. The agent reads and writes the same buckets. */
    String SOURCE_BUCKET = "translate-pdf-sources";
    String RESULT_BUCKET = "translate-pdf-results";

    /** Records a translation of an already stored source PDF and starts it. */
    PdfTranslationResponse createTranslation(
            UUID userId,
            UUID id,
            String fileName,
            String sourcePath,
            String sourceLanguage,
            String targetLanguage
    );
}
