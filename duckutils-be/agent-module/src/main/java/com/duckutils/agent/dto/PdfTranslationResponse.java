package com.duckutils.agent.dto;

import com.duckutils.agent.entities.PdfTranslation;
import com.duckutils.agent.entities.PdfTranslationStatus;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record PdfTranslationResponse(
        UUID id,
        String fileName,
        String sourceLanguage,
        String targetLanguage,
        PdfTranslationStatus status,
        List<PdfTranslation.Step> steps,
        Progress progress,
        Integer pageCount,
        String error,
        UUID retryOf,
        Instant createdAt,
        Instant updatedAt
) {

    /** Pages of the translate step. */
    public record Progress(int total, int completed, int failed) {
    }

    public static PdfTranslationResponse from(PdfTranslation t) {
        Progress progress = t.getProgressTotal() == null ? null
                : new Progress(t.getProgressTotal(), t.getProgressCompleted(), t.getProgressFailed());
        return new PdfTranslationResponse(
                t.getId(),
                t.getFileName(),
                t.getSourceLanguage(),
                t.getTargetLanguage(),
                t.getStatus(),
                t.getSteps(),
                progress,
                t.getPageCount(),
                t.getError(),
                t.getRetryOf(),
                t.getCreatedAt(),
                t.getUpdatedAt()
        );
    }
}
