package com.duckutils.agent.services;

import com.duckutils.agent.dto.PdfTranslationResponse;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

/** Translations of the user with this email; those of others do not exist for them. */
public interface PdfTranslationService {

    record Download(String fileName, byte[] content) {
    }

    PdfTranslationResponse createTranslation(
            String email,
            MultipartFile file,
            String sourceLanguage,
            String targetLanguage
    ) throws IOException;

    List<PdfTranslationResponse> listTranslations(String email);

    PdfTranslationResponse getTranslation(String email, UUID id);

    PdfTranslationResponse cancelTranslation(String email, UUID id);

    PdfTranslationResponse retryTranslation(String email, UUID id);

    Download downloadTranslatedPdf(String email, UUID id) throws IOException;

    /** Copies the state of the agent run into the translation. Not tied to a user: for the scheduler. */
    void syncStatusFromAgent(UUID id);
}
