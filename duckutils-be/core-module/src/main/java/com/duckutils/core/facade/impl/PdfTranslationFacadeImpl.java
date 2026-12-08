package com.duckutils.core.facade.impl;

import com.duckutils.agent.dto.AgentRunSnapshot;
import com.duckutils.agent.dto.PdfTranslationResponse;
import com.duckutils.agent.services.AgentTaskService;
import com.duckutils.agent.services.PdfTranslationService;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.core.dto.FileDownload;
import com.duckutils.core.facade.PdfTranslationFacade;
import com.duckutils.core.service.TaskFiles;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class PdfTranslationFacadeImpl implements PdfTranslationFacade {

    private final PdfTranslationService translationService;
    private final TaskFiles files;

    @Override
    public PdfTranslationResponse createTranslation(
            UUID userId,
            MultipartFile file,
            String sourceLanguage,
            String targetLanguage
    ) throws IOException {
        files.requireSourceLanguage(sourceLanguage);
        if (!TaskFiles.LANGUAGES.contains(targetLanguage)) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, "targetLanguage: unsupported language");
        }

        TaskFiles.SourcePdf source = files.storeSource(
                file,
                PdfTranslationService.SOURCE_BUCKET,
                PdfTranslationService.RESULT_BUCKET
        );
        return translationService.createTranslation(
                userId,
                source.id(),
                source.fileName(),
                source.path(),
                sourceLanguage,
                targetLanguage
        );
    }

    @Override
    public List<PdfTranslationResponse> listTranslations(UUID userId) {
        return translationService.list(userId);
    }

    @Override
    public PdfTranslationResponse getTranslation(UUID userId, UUID id) {
        return translationService.get(userId, id);
    }

    @Override
    public PdfTranslationResponse cancelTranslation(UUID userId, UUID id) {
        return translationService.cancel(userId, id);
    }

    @Override
    public PdfTranslationResponse retryTranslation(UUID userId, UUID id) {
        // the agent uploads the result there
        files.ensureBuckets(PdfTranslationService.SOURCE_BUCKET, PdfTranslationService.RESULT_BUCKET);
        return translationService.retry(userId, id);
    }

    @Override
    public FileDownload downloadTranslatedPdf(UUID userId, UUID id) throws IOException {
        AgentTaskService.ResultFile result = translationService.getResultFile(userId, id);
        byte[] content = files.read(PdfTranslationService.RESULT_BUCKET, result.path());
        return new FileDownload(result.downloadName(), content);
    }

    @Override
    public void updateTranslationStatus(UUID id, AgentRunSnapshot run) {
        translationService.updateStatus(id, run);
    }
}
