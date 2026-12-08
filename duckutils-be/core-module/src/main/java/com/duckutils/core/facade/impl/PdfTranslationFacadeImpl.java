package com.duckutils.core.facade.impl;

import com.duckutils.agent.dto.AgentRunSnapshot;
import com.duckutils.agent.dto.PdfTranslationResponse;
import com.duckutils.agent.services.PdfTranslationService;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ResourceAlreadyExistsException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.duckutils.core.facade.PdfTranslationFacade;
import com.duckutils.storage.dto.CreateBucketRequest;
import com.duckutils.storage.dto.UploadObjectRequest;
import com.duckutils.storage.services.StorageService;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class PdfTranslationFacadeImpl implements PdfTranslationFacade {

    private static final Set<String> TARGET_LANGUAGES = Set.of(
            "en",
            "vi",
            "ja",
            "zh",
            "ko",
            "fr",
            "de",
            "es"
    );
    private static final String AUTO = "auto";
    private static final byte[] PDF_MAGIC = "%PDF-".getBytes(StandardCharsets.US_ASCII);
    private static final int MAX_NAME_LENGTH = 255;

    private final PdfTranslationService translationService;
    private final StorageService storageService;

    @Override
    public PdfTranslationResponse createTranslation(
            UUID userId,
            MultipartFile file,
            String sourceLanguage,
            String targetLanguage
    ) throws IOException {
        // check everything before the file is stored
        boolean isSourceSupported = AUTO.equals(sourceLanguage) || TARGET_LANGUAGES.contains(sourceLanguage);
        if (!isSourceSupported) {
            throw badRequest("sourceLanguage: unsupported language");
        }
        if (!TARGET_LANGUAGES.contains(targetLanguage)) {
            throw badRequest("targetLanguage: unsupported language");
        }

        // the content must start like a PDF, whatever the file is called
        try (InputStream content = file.getInputStream()) {
            byte[] start = content.readNBytes(PDF_MAGIC.length);
            if (!Arrays.equals(start, PDF_MAGIC)) {
                throw badRequest("file: must be a PDF");
            }
        }

        // keep only the name itself: no folders, no control characters, not too long
        String originalName = file.getOriginalFilename() == null ? "" : file.getOriginalFilename();
        int lastSeparator = Math.max(originalName.lastIndexOf('/'), originalName.lastIndexOf('\\'));
        String fileName = originalName.substring(lastSeparator + 1).replaceAll("\\p{Cntrl}", "").strip();
        if (fileName.isEmpty()) {
            fileName = "document.pdf";
        }
        if (fileName.length() > MAX_NAME_LENGTH) {
            fileName = fileName.substring(fileName.length() - MAX_NAME_LENGTH);
        }

        // store the source PDF, where the agent reads it from
        UUID id = UUID.randomUUID();
        String sourcePath = id + ".pdf";
        ensureBuckets();
        UploadObjectRequest upload = UploadObjectRequest.builder()
                .bucketId(storageService.getBucketByName(PdfTranslationService.SOURCE_BUCKET).getId())
                .path(sourcePath)
                .originalFilename(fileName)
                .contentType("application/pdf")
                .sizeBytes(file.getSize())
                .build();
        storageService.uploadObject(upload, file);

        return translationService.createTranslation(
                userId,
                id,
                fileName,
                sourcePath,
                sourceLanguage,
                targetLanguage
        );
    }

    @Override
    public List<PdfTranslationResponse> listTranslations(UUID userId) {
        return translationService.listTranslations(userId);
    }

    @Override
    public PdfTranslationResponse getTranslation(UUID userId, UUID id) {
        return translationService.getTranslation(userId, id);
    }

    @Override
    public PdfTranslationResponse cancelTranslation(UUID userId, UUID id) {
        return translationService.cancelTranslation(userId, id);
    }

    @Override
    public PdfTranslationResponse retryTranslation(UUID userId, UUID id) {
        ensureBuckets(); // the agent uploads the result there
        return translationService.retryTranslation(userId, id);
    }

    @Override
    public Download downloadTranslatedPdf(UUID userId, UUID id) throws IOException {
        PdfTranslationService.ResultFile result = translationService.getResultFile(userId, id);

        // read the translated PDF, where the agent uploaded it
        UUID bucketId = storageService.getBucketByName(PdfTranslationService.RESULT_BUCKET).getId();
        byte[] content = storageService.downloadFile(bucketId, result.path()).getContent();

        return new Download(result.downloadName(), content);
    }

    @Override
    public void updateTranslationStatus(UUID id, AgentRunSnapshot run) {
        translationService.updateTranslationStatus(id, run);
    }

    /** Creates the translation buckets that are missing. */
    private void ensureBuckets() {
        List<String> names = List.of(PdfTranslationService.SOURCE_BUCKET, PdfTranslationService.RESULT_BUCKET);
        for (String name : names) {
            try {
                storageService.getBucketByName(name);
            } catch (ResourceNotFoundException missing) {
                try {
                    storageService.createBucket(CreateBucketRequest.builder()
                            .name(name)
                            .build());
                } catch (ResourceAlreadyExistsException | DataIntegrityViolationException createdMeanwhile) {
                    // another request created it first
                }
            }
        }
    }

    private ApiException badRequest(String message) {
        return new ApiException(ResponseStatus.BAD_REQUEST, message);
    }
}
