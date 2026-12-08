package com.duckutils.agent.services.impl;

import com.duckutils.agent.client.AgentRunClient;
import com.duckutils.agent.dto.AgentRunSnapshot;
import com.duckutils.agent.dto.PdfTranslationResponse;
import com.duckutils.agent.entities.PdfTranslation;
import com.duckutils.agent.entities.PdfTranslationStatus;
import com.duckutils.agent.exception.AgentCallException;
import com.duckutils.agent.repositories.PdfTranslationRepository;
import com.duckutils.agent.services.PdfTranslationService;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.function.UnaryOperator;

@Service
@RequiredArgsConstructor
@Slf4j
public class PdfTranslationServiceImpl implements PdfTranslationService {

    private static final String WORKFLOW = "pdf_translation";
    private static final String REJECTED = "The translation service rejected the request.";
    private static final String UNAVAILABLE = "The translation service is unavailable. Please try again later.";
    private static final String INTERRUPTED = "The translation was interrupted. Please retry.";
    private static final String NO_RESULT = "The translated file was not delivered. Please retry.";

    private final PdfTranslationRepository repository;
    private final AgentRunClient agent;
    private final TransactionTemplate transaction;

    /** How long a run may stay unanswered before it counts as failed. */
    @Value("${app.pdf-translation.agent-timeout}")
    private Duration agentTimeout;

    @Override
    public PdfTranslationResponse createTranslation(
            UUID userId,
            UUID id,
            String fileName,
            String sourcePath,
            String sourceLanguage,
            String targetLanguage
    ) {
        return saveAndStartRun(PdfTranslation.builder()
                .id(id)
                .userId(userId)
                .fileName(fileName)
                .sourceLanguage(sourceLanguage)
                .targetLanguage(targetLanguage)
                .sourcePath(sourcePath));
    }

    @Override
    public List<PdfTranslationResponse> listTranslations(UUID userId) {
        return repository.findByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(PdfTranslationResponse::from)
                .toList();
    }

    @Override
    public PdfTranslationResponse getTranslation(UUID userId, UUID id) {
        return PdfTranslationResponse.from(findOwnedTranslation(userId, id));
    }

    @Override
    public PdfTranslationResponse cancelTranslation(UUID userId, UUID id) {
        PdfTranslation translation = findOwnedTranslation(userId, id);

        // it may have just finished, so ask the agent before cancelling
        if (!translation.getStatus().isFinished()) {
            syncStatusFromAgent(id);
            translation = findOwnedTranslation(userId, id);
        }

        if (!translation.getStatus().isFinished()) {
            // stop the run; the translation is cancelled even if the agent cannot be reached
            try {
                agent.cancelRun(id.toString(), translation.getUserId().toString());
                syncStatusFromAgent(id); // takes over how far the run got
            } catch (AgentCallException e) {
                log.warn("Cancelling translation {} without the agent: {}", id, e.getMessage());
            }

            // no effect if the sync already finished it
            updateIfUnfinished(id, current -> finishTranslation(current, PdfTranslationStatus.CANCELLED, null));
        }

        return getTranslation(userId, id);
    }

    @Override
    public PdfTranslationResponse retryTranslation(UUID userId, UUID id) {
        PdfTranslation previous = findOwnedTranslation(userId, id);

        boolean canRetry = previous.getStatus() == PdfTranslationStatus.FAILED
                || previous.getStatus() == PdfTranslationStatus.CANCELLED;
        if (!canRetry) {
            throw new ApiException(ResponseStatus.CONFLICT, "Only a failed or cancelled translation can be retried");
        }

        return saveAndStartRun(PdfTranslation.builder()
                .id(UUID.randomUUID())
                .userId(previous.getUserId())
                .fileName(previous.getFileName())
                .sourceLanguage(previous.getSourceLanguage())
                .targetLanguage(previous.getTargetLanguage())
                .sourcePath(previous.getSourcePath())
                .retryOf(previous.getId()));
    }

    @Override
    public ResultFile getResultFile(UUID userId, UUID id) {
        PdfTranslation translation = findOwnedTranslation(userId, id);
        if (translation.getStatus() != PdfTranslationStatus.COMPLETED) {
            throw new ApiException(ResponseStatus.CONFLICT, "The translation is not completed");
        }

        // "report.pdf" in Vietnamese is downloaded as "report.vi.pdf"
        String name = translation.getFileName().replaceFirst("(?i)\\.pdf$", "");
        String downloadName = name + "." + translation.getTargetLanguage() + ".pdf";

        return new ResultFile(downloadName, translation.getResultPath());
    }

    @Override
    public void syncStatusFromAgent(UUID id) {
        PdfTranslation translation = repository.findById(id).orElse(null);
        if (translation == null || translation.getStatus().isFinished()) {
            return;
        }

        // Queued means the start is not confirmed yet. Asking the agent while it is starting the run
        // can wrongly report the run as stopped, so wait; a start that never got through times out.
        boolean silentTooLong = translation.getLastContactAt().isBefore(Instant.now().minus(agentTimeout));
        if (translation.getStatus() == PdfTranslationStatus.QUEUED && !silentTooLong) {
            return;
        }

        // ask the agent how far the run is
        Optional<AgentRunSnapshot> snapshot;
        try {
            snapshot = agent.findRun(id.toString(), translation.getUserId().toString());
        } catch (AgentCallException e) {
            if (silentTooLong) {
                markFailed(id, UNAVAILABLE);
            }
            return;
        }
        if (snapshot.isEmpty()) {
            markFailed(id, INTERRUPTED);
            return;
        }

        updateTranslationStatus(id, snapshot.get());
    }

    @Override
    public void updateTranslationStatus(UUID id, AgentRunSnapshot run) {
        repository.touch(id, Instant.now());
        String status = run.status() == null ? "" : run.status();

        // the agent reports where it saved the translated PDF
        Object targetPath = run.result() == null ? null : run.result().get("target_path");

        updateIfUnfinished(id, current -> {
            // copy the steps
            if (run.steps() != null && !run.steps().isEmpty()) {
                current.setSteps(run.steps().stream()
                        .map(step -> new PdfTranslation.Step(
                                step.id(),
                                step.label(),
                                PdfTranslation.Step.Status.from(step.status())))
                        .toList());
            }

            // copy the page counts
            AgentRunSnapshot.Progress progress = run.progress();
            if (progress != null && progress.total() != null) {
                current.setProgressTotal(progress.total());
                current.setProgressCompleted(progress.completed() == null ? 0 : progress.completed());
                current.setProgressFailed(progress.failed() == null ? 0 : progress.failed());
            }
            if (run.pageCount() != null) {
                current.setPageCount(run.pageCount());
            }

            // take over the status
            switch (status) {
                case "completed" -> {
                    if (targetPath instanceof String resultPath && !resultPath.isBlank()) {
                        current.setResultPath(resultPath);
                        finishTranslation(current, PdfTranslationStatus.COMPLETED, null);
                    } else {
                        finishTranslation(current, PdfTranslationStatus.FAILED, NO_RESULT);
                    }
                }
                case "failed" -> {
                    boolean hasError = run.error() != null && !run.error().isBlank();
                    String error = hasError ? run.error() : "Translation failed";
                    finishTranslation(current, PdfTranslationStatus.FAILED, error);
                }
                case "cancelled" -> finishTranslation(current, PdfTranslationStatus.CANCELLED, null);
                default -> current.setStatus(PdfTranslationStatus.RUNNING);
            }
        });
    }

    /**
     * Saves a new translation and starts its run. If the agent cannot take it, the translation stays
     * in the history as failed and the caller gets a 502.
     */
    private PdfTranslationResponse saveAndStartRun(PdfTranslation.PdfTranslationBuilder builder) {
        PdfTranslation translation = builder
                .status(PdfTranslationStatus.QUEUED)
                .steps(PdfTranslation.Step.initial())
                .lastContactAt(Instant.now())
                .build();
        repository.saveAndFlush(translation);
        UUID id = translation.getId();

        // what the agent needs to do the work
        Map<String, Object> payload = new HashMap<>();
        payload.put("source_bucket", SOURCE_BUCKET);
        payload.put("source_path", translation.getSourcePath());
        payload.put("source_language", translation.getSourceLanguage());
        payload.put("target_language", translation.getTargetLanguage());
        payload.put("target_bucket", RESULT_BUCKET);
        payload.put("target_path", id + ".pdf");
        if (translation.getRetryOf() != null) {
            payload.put("retry_of", translation.getRetryOf().toString());
        }

        try {
            agent.startRun(
                    id.toString(),
                    translation.getUserId().toString(),
                    WORKFLOW,
                    payload
            );
        } catch (AgentCallException e) {
            String message = e.isRejected() ? REJECTED : UNAVAILABLE;
            markFailed(id, message);
            throw new ApiException(ResponseStatus.EXTERNAL_SERVICE_ERROR, message);
        }

        updateIfUnfinished(id, current -> current.setStatus(PdfTranslationStatus.RUNNING));
        return PdfTranslationResponse.from(repository.findById(id).orElseThrow());
    }

    private PdfTranslation findOwnedTranslation(UUID userId, UUID id) {
        return repository.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Translation not found"));
    }

    private void markFailed(UUID id, String error) {
        updateIfUnfinished(id, translation -> finishTranslation(translation, PdfTranslationStatus.FAILED, error));
    }

    /**
     * The only way a stored translation changes after it was created. Applies the change under a
     * row lock; a finished translation never changes again.
     */
    private void updateIfUnfinished(UUID id, Consumer<PdfTranslation> change) {
        transaction.executeWithoutResult(tx -> repository.findForUpdate(id)
                .filter(translation -> !translation.getStatus().isFinished())
                .ifPresent(change));
    }

    /** Sets the final status and closes the steps that were still open. */
    private void finishTranslation(PdfTranslation translation, PdfTranslationStatus status, String error) {
        translation.setStatus(status);
        translation.setError(error);

        UnaryOperator<PdfTranslation.Step> close = switch (status) {
            case COMPLETED -> step -> step.withStatus(PdfTranslation.Step.Status.COMPLETED);
            case FAILED -> step -> step.status() == PdfTranslation.Step.Status.RUNNING
                    ? step.withStatus(PdfTranslation.Step.Status.FAILED) : step;
            default -> step -> step.status() == PdfTranslation.Step.Status.RUNNING
                    ? step.withStatus(PdfTranslation.Step.Status.WAITING) : step;
        };
        List<PdfTranslation.Step> steps = translation.getSteps().stream().map(close).toList();
        translation.setSteps(steps);

        log.info(
                "Translation {} {}{}",
                translation.getId(),
                status.value(),
                error == null ? "" : ": " + error
        );
    }
}
