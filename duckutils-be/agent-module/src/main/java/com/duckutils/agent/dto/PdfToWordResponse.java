package com.duckutils.agent.dto;

import com.duckutils.agent.entities.AgentTask;
import com.duckutils.agent.entities.AgentTaskStatus;
import com.duckutils.agent.entities.PdfToWord;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record PdfToWordResponse(
        UUID id,
        String fileName,
        String sourceLanguage,
        AgentTaskStatus status,
        List<AgentTask.Step> steps,
        Integer pageCount,
        Integer scannedPages,
        String error,
        UUID retryOf,
        Instant createdAt,
        Instant updatedAt
) {

    public static PdfToWordResponse from(PdfToWord conversion) {
        return new PdfToWordResponse(
                conversion.getId(),
                conversion.getFileName(),
                conversion.getSourceLanguage(),
                conversion.getStatus(),
                conversion.getSteps(),
                conversion.getPageCount(),
                conversion.getScannedPages(),
                conversion.getError(),
                conversion.getRetryOf(),
                conversion.getCreatedAt(),
                conversion.getUpdatedAt()
        );
    }
}
