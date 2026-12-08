package com.duckutils.core.service.pdftranslation;

import com.duckutils.agentgateway.client.AgentRunClient;
import com.duckutils.agentgateway.dto.AgentRunSnapshot;
import com.duckutils.agentgateway.exception.AgentCallException;
import com.duckutils.core.entity.PdfTranslation;
import com.duckutils.core.entity.PdfTranslationStatus;
import com.duckutils.core.entity.PdfTranslationStep;
import com.duckutils.core.repository.PdfTranslationRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.UnaryOperator;

/** Copies the state of a run from the agent service into the stored translation. */
@Component
@RequiredArgsConstructor
@Slf4j
public class PdfTranslationSynchronizer {

    static final String UNAVAILABLE = "The translation service is unavailable. Please try again later.";
    private static final String INTERRUPTED = "The translation was interrupted. Please retry.";
    private static final String NO_RESULT = "The translated file was not delivered. Please retry.";

    private final PdfTranslationRepository repository;
    private final PdfTranslationStore store;
    private final PdfTranslationFiles files;
    private final AgentRunClient agent;

    /** How long a run may stay unanswered before it counts as failed. */
    @Value("${app.pdf-translation.agent-timeout}")
    private Duration agentTimeout;

    public void sync(UUID id) {
        PdfTranslation translation = repository.findById(id).orElse(null);
        if (translation == null || !translation.getStatus().isActive()) {
            return;
        }
        boolean silentTooLong = translation.getLastContactAt().isBefore(Instant.now().minus(agentTimeout));
        // Queued means the start is not confirmed yet. Asking the agent while it is starting the run
        // can wrongly report the run as stopped, so wait; a start that never got through times out.
        if (translation.getStatus() == PdfTranslationStatus.QUEUED && !silentTooLong) {
            return;
        }

        Optional<AgentRunSnapshot> run;
        try {
            run = agent.findRun(id.toString(), translation.getUserId().toString());
        } catch (AgentCallException e) {
            if (silentTooLong) {
                fail(id, UNAVAILABLE);
            }
            return;
        }

        if (run.isPresent()) {
            repository.touch(id, Instant.now());
            apply(id, run.get());
        } else {
            fail(id, INTERRUPTED);
        }
    }

    public void markRunning(UUID id) {
        store.updateIfActive(id, translation -> translation.setStatus(PdfTranslationStatus.RUNNING));
    }

    public void fail(UUID id, String error) {
        store.updateIfActive(id, translation -> finish(translation, PdfTranslationStatus.FAILED, error));
    }

    public void cancelled(UUID id) {
        store.updateIfActive(id, translation -> finish(translation, PdfTranslationStatus.CANCELLED, null));
    }

    private void apply(UUID id, AgentRunSnapshot run) {
        String status = run.status() == null ? "" : run.status();
        Optional<String> result = "completed".equals(status) ? files.findResult(id) : Optional.empty();

        store.updateIfActive(id, translation -> {
            copyProgress(translation, run);
            switch (status) {
                case "completed" -> {
                    if (result.isPresent()) {
                        translation.setResultPath(result.get());
                        finish(translation, PdfTranslationStatus.COMPLETED, null);
                    } else {
                        finish(translation, PdfTranslationStatus.FAILED, NO_RESULT);
                    }
                }
                case "failed" -> finish(translation, PdfTranslationStatus.FAILED,
                        run.error() == null || run.error().isBlank() ? "Translation failed" : run.error());
                case "cancelled" -> finish(translation, PdfTranslationStatus.CANCELLED, null);
                default -> translation.setStatus(PdfTranslationStatus.RUNNING);
            }
        });
    }

    private void copyProgress(PdfTranslation translation, AgentRunSnapshot run) {
        if (run.steps() != null && !run.steps().isEmpty()) {
            translation.setSteps(run.steps().stream()
                    .map(step -> new PdfTranslationStep(step.id(), step.label(), step.status()))
                    .toList());
        }
        AgentRunSnapshot.Progress progress = run.progress();
        if (progress != null && progress.total() != null) {
            translation.setProgressTotal(progress.total());
            translation.setProgressCompleted(progress.completed() == null ? 0 : progress.completed());
            translation.setProgressFailed(progress.failed() == null ? 0 : progress.failed());
        }
        if (run.pageCount() != null) {
            translation.setPageCount(run.pageCount());
        }
    }

    private void finish(PdfTranslation translation, PdfTranslationStatus status, String error) {
        translation.setStatus(status);
        translation.setError(error);
        UnaryOperator<PdfTranslationStep> close = switch (status) {
            case COMPLETED -> step -> step.withStatus(PdfTranslationStep.COMPLETED);
            case FAILED -> step -> PdfTranslationStep.RUNNING.equals(step.status())
                    ? step.withStatus(PdfTranslationStep.FAILED) : step;
            default -> step -> PdfTranslationStep.RUNNING.equals(step.status())
                    ? step.withStatus(PdfTranslationStep.WAITING) : step;
        };
        List<PdfTranslationStep> steps = translation.getSteps().stream().map(close).toList();
        translation.setSteps(steps);
        log.info("Translation {} {}{}", translation.getId(), status.value(), error == null ? "" : ": " + error);
    }
}
