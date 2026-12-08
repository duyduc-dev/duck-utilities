package com.duckutils.core.facade.impl;

import com.duckutils.agent.dto.AgentRunSnapshot;
import com.duckutils.agent.dto.PdfToWordResponse;
import com.duckutils.agent.services.AgentTaskService;
import com.duckutils.agent.services.PdfToWordService;
import com.duckutils.core.dto.FileDownload;
import com.duckutils.core.facade.PdfToWordFacade;
import com.duckutils.core.service.TaskFiles;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class PdfToWordFacadeImpl implements PdfToWordFacade {

    private final PdfToWordService conversionService;
    private final TaskFiles files;

    @Override
    public PdfToWordResponse createConversion(
            UUID userId,
            MultipartFile file,
            String sourceLanguage
    ) throws IOException {
        files.requireSourceLanguage(sourceLanguage);
        TaskFiles.SourcePdf source = files.storeSource(
                file,
                PdfToWordService.SOURCE_BUCKET,
                PdfToWordService.RESULT_BUCKET
        );
        return conversionService.createConversion(
                userId,
                source.id(),
                source.fileName(),
                source.path(),
                sourceLanguage
        );
    }

    @Override
    public List<PdfToWordResponse> listConversions(UUID userId) {
        return conversionService.list(userId);
    }

    @Override
    public PdfToWordResponse getConversion(UUID userId, UUID id) {
        return conversionService.get(userId, id);
    }

    @Override
    public PdfToWordResponse cancelConversion(UUID userId, UUID id) {
        return conversionService.cancel(userId, id);
    }

    @Override
    public PdfToWordResponse retryConversion(UUID userId, UUID id) {
        // the agent uploads the result there
        files.ensureBuckets(PdfToWordService.SOURCE_BUCKET, PdfToWordService.RESULT_BUCKET);
        return conversionService.retry(userId, id);
    }

    @Override
    public FileDownload downloadWordFile(UUID userId, UUID id) throws IOException {
        AgentTaskService.ResultFile result = conversionService.getResultFile(userId, id);
        byte[] content = files.read(PdfToWordService.RESULT_BUCKET, result.path());
        return new FileDownload(result.downloadName(), content);
    }

    @Override
    public void updateConversionStatus(UUID id, AgentRunSnapshot run) {
        conversionService.updateStatus(id, run);
    }
}
