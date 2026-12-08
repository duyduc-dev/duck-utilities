package com.duckutils.core.facade;

import com.duckutils.agent.dto.AgentRunSnapshot;
import com.duckutils.agent.dto.PdfToWordResponse;
import com.duckutils.core.dto.FileDownload;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

public interface PdfToWordFacade {

    PdfToWordResponse createConversion(
            UUID userId,
            MultipartFile file,
            String sourceLanguage
    ) throws IOException;

    List<PdfToWordResponse> listConversions(UUID userId);

    PdfToWordResponse getConversion(UUID userId, UUID id);

    PdfToWordResponse cancelConversion(UUID userId, UUID id);

    PdfToWordResponse retryConversion(UUID userId, UUID id);

    FileDownload downloadWordFile(UUID userId, UUID id) throws IOException;

    void updateConversionStatus(UUID id, AgentRunSnapshot run);
}
