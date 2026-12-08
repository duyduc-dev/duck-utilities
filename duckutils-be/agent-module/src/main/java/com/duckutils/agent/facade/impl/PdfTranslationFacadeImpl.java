package com.duckutils.agent.facade.impl;

import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.duckutils.agent.dto.pdftranslation.PdfTranslationResponse;
import com.duckutils.agent.entities.PdfTranslation;
import com.duckutils.agent.entities.PdfTranslationStatus;
import com.duckutils.agent.entities.PdfTranslationStep;
import com.duckutils.agent.facade.PdfTranslationFacade;
import com.duckutils.agent.repository.PdfTranslationRepository;
import com.duckutils.agent.service.pdftranslation.PdfTranslationFiles;
import com.duckutils.agent.service.pdftranslation.PdfTranslationRunner;
import com.duckutils.agent.service.pdftranslation.PdfTranslationSynchronizer;
import com.duckutils.usermanagement.repositories.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class PdfTranslationFacadeImpl implements PdfTranslationFacade {

    private static final Set<String> TARGET_LANGUAGES = Set.of("en", "vi", "ja", "zh", "ko", "fr", "de", "es");
    private static final String AUTO = "auto";
    private static final byte[] PDF_MAGIC = "%PDF-".getBytes(StandardCharsets.US_ASCII);
    private static final int MAX_NAME_LENGTH = 255;

    private final UserRepository userRepository;
    private final PdfTranslationRepository repository;
    private final PdfTranslationFiles files;
    private final PdfTranslationRunner runner;
    private final PdfTranslationSynchronizer synchronizer;

    @Override
    public PdfTranslationResponse create(String email, MultipartFile file, String sourceLanguage,
                                      String targetLanguage) throws IOException {
        UUID userId = userId(email);
        if (!AUTO.equals(sourceLanguage) && !TARGET_LANGUAGES.contains(sourceLanguage)) {
            throw invalid("sourceLanguage: unsupported language");
        }
        if (!TARGET_LANGUAGES.contains(targetLanguage)) {
            throw invalid("targetLanguage: unsupported language");
        }
        requirePdf(file);

        UUID id = UUID.randomUUID();
        String sourcePath = id + ".pdf";
        String fileName = cleanName(file.getOriginalFilename());
        files.ensureBuckets();
        files.saveSource(sourcePath, file, fileName);

        return start(PdfTranslation.builder()
                .id(id)
                .userId(userId)
                .fileName(fileName)
                .sourceLanguage(sourceLanguage)
                .targetLanguage(targetLanguage)
                .sourcePath(sourcePath));
    }

    @Override
    public List<PdfTranslationResponse> list(String email) {
        return repository.findByUserIdOrderByCreatedAtDesc(userId(email)).stream()
                .map(PdfTranslationResponse::from)
                .toList();
    }

    @Override
    public PdfTranslationResponse get(String email, UUID id) {
        return PdfTranslationResponse.from(owned(email, id));
    }

    @Override
    public PdfTranslationResponse cancel(String email, UUID id) {
        if (owned(email, id).getStatus().isActive()) {
            synchronizer.sync(id); // it may have just finished
            PdfTranslation current = owned(email, id);
            if (current.getStatus().isActive()) {
                runner.cancel(current);
            }
        }
        return get(email, id);
    }

    @Override
    public PdfTranslationResponse retry(String email, UUID id) {
        PdfTranslation previous = owned(email, id);
        if (previous.getStatus() != PdfTranslationStatus.FAILED && previous.getStatus() != PdfTranslationStatus.CANCELLED) {
            throw new ApiException(ResponseStatus.CONFLICT, "Only a failed or cancelled translation can be retried");
        }
        files.ensureBuckets();
        return start(PdfTranslation.builder()
                .id(UUID.randomUUID())
                .userId(previous.getUserId())
                .fileName(previous.getFileName())
                .sourceLanguage(previous.getSourceLanguage())
                .targetLanguage(previous.getTargetLanguage())
                .sourcePath(previous.getSourcePath())
                .retryOf(previous.getId()));
    }

    @Override
    public Download download(String email, UUID id) throws IOException {
        PdfTranslation translation = owned(email, id);
        if (translation.getStatus() != PdfTranslationStatus.COMPLETED) {
            throw new ApiException(ResponseStatus.CONFLICT, "The translation is not completed");
        }
        String name = translation.getFileName().replaceFirst("(?i)\\.pdf$", "");
        return new Download(name + "." + translation.getTargetLanguage() + ".pdf",
                files.readResult(translation.getResultPath()));
    }

    private PdfTranslationResponse start(PdfTranslation.PdfTranslationBuilder builder) {
        PdfTranslation translation = builder
                .status(PdfTranslationStatus.QUEUED)
                .steps(PdfTranslationStep.initial())
                .lastContactAt(Instant.now())
                .build();
        repository.saveAndFlush(translation);
        runner.start(translation);
        return PdfTranslationResponse.from(repository.findById(translation.getId()).orElseThrow());
    }

    private PdfTranslation owned(String email, UUID id) {
        return repository.findByIdAndUserId(id, userId(email))
                .orElseThrow(() -> new ResourceNotFoundException("Translation not found"));
    }

    private UUID userId(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new ResourceNotFoundException(ResponseStatus.USER_NOT_FOUND))
                .getId();
    }

    private void requirePdf(MultipartFile file) throws IOException {
        try (InputStream content = file.getInputStream()) {
            if (!Arrays.equals(content.readNBytes(PDF_MAGIC.length), PDF_MAGIC)) {
                throw invalid("file: must be a PDF");
            }
        }
    }

    private String cleanName(String original) {
        String name = original == null ? "" : original.substring(
                Math.max(original.lastIndexOf('/'), original.lastIndexOf('\\')) + 1);
        name = name.replaceAll("\\p{Cntrl}", "").strip();
        if (name.isEmpty()) {
            return "document.pdf";
        }
        return name.length() <= MAX_NAME_LENGTH ? name : name.substring(name.length() - MAX_NAME_LENGTH);
    }

    private ApiException invalid(String message) {
        return new ApiException(ResponseStatus.BAD_REQUEST, message);
    }
}
