package com.duckutils.core.facade;

import com.duckutils.agent.dto.AgentRunSnapshot;
import com.duckutils.agent.dto.PdfTranslationResponse;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

public interface PdfTranslationFacade {

    record Download(String fileName, byte[] content) {
    }

    PdfTranslationResponse createTranslation(
            UUID userId,
            MultipartFile file,
            String sourceLanguage,
            String targetLanguage
    ) throws IOException;

    List<PdfTranslationResponse> listTranslations(UUID userId);

    PdfTranslationResponse getTranslation(UUID userId, UUID id);

    PdfTranslationResponse cancelTranslation(UUID userId, UUID id);

    PdfTranslationResponse retryTranslation(UUID userId, UUID id);

    Download downloadTranslatedPdf(UUID userId, UUID id) throws IOException;

    void updateTranslationStatus(UUID id, AgentRunSnapshot run);
}
