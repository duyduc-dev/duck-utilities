package com.duckutils.core.facade;

import com.duckutils.agent.dto.AgentRunSnapshot;
import com.duckutils.agent.dto.PdfTranslationResponse;
import com.duckutils.core.dto.FileDownload;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

public interface PdfTranslationFacade {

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

    FileDownload downloadTranslatedPdf(UUID userId, UUID id) throws IOException;

    void updateTranslationStatus(UUID id, AgentRunSnapshot run);
}
