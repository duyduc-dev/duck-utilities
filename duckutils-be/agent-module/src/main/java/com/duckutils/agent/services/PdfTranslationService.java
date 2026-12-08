package com.duckutils.agent.services;

import com.duckutils.agent.dto.AgentRunSnapshot;
import com.duckutils.agent.dto.PdfTranslationResponse;

import java.util.List;
import java.util.UUID;

/** Translations of one user; those of others do not exist for them. */
public interface PdfTranslationService {

    /** Where the source and translated PDFs are stored. The agent reads and writes the same buckets. */
    String SOURCE_BUCKET = "translate-pdf-sources";
    String RESULT_BUCKET = "translate-pdf-results";

    /** The translated PDF: the name to download it as, and its path in the result bucket. */
    record ResultFile(String downloadName, String path) {
    }

    /** Records a translation of an already stored source PDF and starts it. */
    PdfTranslationResponse createTranslation(
            UUID userId,
            UUID id,
            String fileName,
            String sourcePath,
            String sourceLanguage,
            String targetLanguage
    );

    List<PdfTranslationResponse> listTranslations(UUID userId);

    PdfTranslationResponse getTranslation(UUID userId, UUID id);

    PdfTranslationResponse cancelTranslation(UUID userId, UUID id);

    PdfTranslationResponse retryTranslation(UUID userId, UUID id);

    /** Refused while the translation is not completed. */
    ResultFile getResultFile(UUID userId, UUID id);

    /** Asks the agent about the run and applies the answer. Not tied to a user: for the scheduler. */
    void syncStatusFromAgent(UUID id);

    /** Copies the state of an agent run into the translation. Not tied to a user: for the agent. */
    void updateTranslationStatus(UUID id, AgentRunSnapshot run);
}
