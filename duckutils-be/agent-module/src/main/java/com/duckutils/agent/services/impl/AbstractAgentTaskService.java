package com.duckutils.agent.services.impl;

import com.duckutils.agent.client.AgentRunClient;
import com.duckutils.agent.dto.AgentRunSnapshot;
import com.duckutils.agent.entities.AgentTask;
import com.duckutils.agent.entities.AgentTaskStatus;
import com.duckutils.agent.exception.AgentCallException;
import com.duckutils.agent.repositories.AgentTaskRepository;
import com.duckutils.agent.services.AgentTaskService;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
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

/** The life of a task, from starting its run on the agent service to the finished file. */
@Slf4j
public abstract class AbstractAgentTaskService<T extends AgentTask, R> implements AgentTaskService<R> {

    /**
     * What sets one kind of task apart.
     *
     * @param noun what a task is called in messages, e.g. "translation"
     * @param done what happened to a finished file, e.g. "translated"
     */
    protected record Kind(
            String workflow,
            String noun,
            String done,
            String sourceBucket,
            String resultBucket,
            String resultExtension
    ) {
    }

    private final Kind kind;
    private final AgentTaskRepository<T> repository;
    private final AgentRunClient agent;
    private final TransactionTemplate transaction;

    /** How long a run may stay unanswered before it counts as failed. */
    @Value("${app.agent-run.agent-timeout}")
    private Duration agentTimeout;

    protected AbstractAgentTaskService(
            Kind kind,
            AgentTaskRepository<T> repository,
            AgentRunClient agent,
            TransactionTemplate transaction
    ) {
        this.kind = kind;
        this.repository = repository;
        this.agent = agent;
        this.transaction = transaction;
    }

    protected abstract R toResponse(T task);

    /** Shown until the agent reports its steps; same ids and labels as it uses. */
    protected abstract List<AgentTask.Step> initialSteps();

    /** A new task with the options of the previous one that are not common to all tasks. */
    protected abstract T copyOptions(T previous);

    /** The name the finished file is downloaded as. */
    protected abstract String downloadName(T task);

    /** Adds what the agent needs besides the files and the source language. */
    protected void addToPayload(T task, Map<String, Object> payload) {
    }

    /** Copies what only this kind of task keeps from the run. */
    protected void copyDetails(T task, AgentRunSnapshot run) {
    }

    @Override
    public List<R> list(UUID userId) {
        return repository.findByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(this::toResponse)
                .toList();
    }

    @Override
    public R get(UUID userId, UUID id) {
        return toResponse(findOwned(userId, id));
    }

    @Override
    public R cancel(UUID userId, UUID id) {
        T task = findOwned(userId, id);

        // it may have just finished, so ask the agent before cancelling
        if (!task.getStatus().isFinished()) {
            syncFromAgent(id);
            task = findOwned(userId, id);
        }

        if (!task.getStatus().isFinished()) {
            // stop the run; the task is cancelled even if the agent cannot be reached
            try {
                agent.cancelRun(id.toString(), task.getUserId().toString());
                syncFromAgent(id); // takes over how far the run got
            } catch (AgentCallException e) {
                log.warn("Cancelling {} {} without the agent: {}", kind.noun(), id, e.getMessage());
            }

            // no effect if the sync already finished it
            updateIfUnfinished(id, current -> finish(current, AgentTaskStatus.CANCELLED, null));
        }

        return get(userId, id);
    }

    @Override
    public R retry(UUID userId, UUID id) {
        T previous = findOwned(userId, id);

        boolean canRetry = previous.getStatus() == AgentTaskStatus.FAILED
                || previous.getStatus() == AgentTaskStatus.CANCELLED;
        if (!canRetry) {
            String message = "Only a failed or cancelled " + kind.noun() + " can be retried";
            throw new ApiException(ResponseStatus.CONFLICT, message);
        }

        T next = copyOptions(previous);
        next.setId(UUID.randomUUID());
        next.setUserId(previous.getUserId());
        next.setFileName(previous.getFileName());
        next.setSourceLanguage(previous.getSourceLanguage());
        next.setSourcePath(previous.getSourcePath());
        next.setRetryOf(previous.getId());
        return saveAndStartRun(next);
    }

    @Override
    public ResultFile getResultFile(UUID userId, UUID id) {
        T task = findOwned(userId, id);
        if (task.getStatus() != AgentTaskStatus.COMPLETED) {
            throw new ApiException(ResponseStatus.CONFLICT, "The " + kind.noun() + " is not completed");
        }
        return new ResultFile(downloadName(task), task.getResultPath());
    }

    @Override
    public void syncUnfinished(Instant quietSince) {
        repository.findIdsNotHeardFrom(AgentTaskStatus.UNFINISHED, quietSince).forEach(id -> {
            try {
                syncFromAgent(id);
            } catch (RuntimeException e) {
                log.warn("Could not sync {} {}: {}", kind.noun(), id, e.toString());
            }
        });
    }

    @Override
    public void updateStatus(UUID id, AgentRunSnapshot run) {
        repository.touch(id, Instant.now());
        String status = run.status() == null ? "" : run.status();

        // the agent reports where it saved the finished file
        Object targetPath = run.result() == null ? null : run.result().get("target_path");

        updateIfUnfinished(id, current -> {
            // copy the steps
            if (run.steps() != null && !run.steps().isEmpty()) {
                current.setSteps(run.steps().stream()
                        .map(step -> new AgentTask.Step(
                                step.id(),
                                step.label(),
                                AgentTask.Step.Status.from(step.status())))
                        .toList());
            }
            if (run.pageCount() != null) {
                current.setPageCount(run.pageCount());
            }
            copyDetails(current, run);

            // take over the status
            switch (status) {
                case "completed" -> {
                    if (targetPath instanceof String resultPath && !resultPath.isBlank()) {
                        current.setResultPath(resultPath);
                        finish(current, AgentTaskStatus.COMPLETED, null);
                    } else {
                        String error = "The " + kind.done() + " file was not delivered. Please retry.";
                        finish(current, AgentTaskStatus.FAILED, error);
                    }
                }
                case "failed" -> {
                    boolean hasError = run.error() != null && !run.error().isBlank();
                    String error = hasError ? run.error() : "The " + kind.noun() + " failed";
                    finish(current, AgentTaskStatus.FAILED, error);
                }
                case "cancelled" -> finish(current, AgentTaskStatus.CANCELLED, null);
                default -> current.setStatus(AgentTaskStatus.RUNNING);
            }
        });
    }

    /**
     * Saves a new task and starts its run. If the agent cannot take it, the task stays in the history
     * as failed and the caller gets a 502.
     */
    protected R saveAndStartRun(T task) {
        task.setStatus(AgentTaskStatus.QUEUED);
        task.setSteps(initialSteps());
        task.setLastContactAt(Instant.now());
        repository.saveAndFlush(task);
        UUID id = task.getId();

        // what the agent needs to do the work
        Map<String, Object> payload = new HashMap<>();
        payload.put("source_bucket", kind.sourceBucket());
        payload.put("source_path", task.getSourcePath());
        payload.put("source_language", task.getSourceLanguage());
        payload.put("target_bucket", kind.resultBucket());
        payload.put("target_path", id + kind.resultExtension());
        addToPayload(task, payload);

        try {
            agent.startRun(
                    id.toString(),
                    task.getUserId().toString(),
                    kind.workflow(),
                    payload
            );
        } catch (AgentCallException e) {
            String message = e.isRejected()
                    ? "The " + kind.noun() + " service rejected the request."
                    : unavailable();
            markFailed(id, message);
            throw new ApiException(ResponseStatus.EXTERNAL_SERVICE_ERROR, message);
        }

        updateIfUnfinished(id, current -> current.setStatus(AgentTaskStatus.RUNNING));
        return toResponse(repository.findById(id).orElseThrow());
    }

    /** Asks the agent about the run and applies the answer. */
    private void syncFromAgent(UUID id) {
        T task = repository.findById(id).orElse(null);
        if (task == null || task.getStatus().isFinished()) {
            return;
        }

        // Queued means the start is not confirmed yet. Asking the agent while it is starting the run
        // can wrongly report the run as stopped, so wait; a start that never got through times out.
        boolean silentTooLong = task.getLastContactAt().isBefore(Instant.now().minus(agentTimeout));
        if (task.getStatus() == AgentTaskStatus.QUEUED && !silentTooLong) {
            return;
        }

        // ask the agent how far the run is; a long run is fine as long as the agent answers
        Optional<AgentRunSnapshot> snapshot;
        try {
            snapshot = agent.findRun(id.toString(), task.getUserId().toString());
        } catch (AgentCallException e) {
            if (silentTooLong) {
                markFailed(id, unavailable());
            }
            return;
        }
        if (snapshot.isEmpty()) {
            markFailed(id, "The " + kind.noun() + " was interrupted. Please retry.");
            return;
        }

        updateStatus(id, snapshot.get());
    }

    private T findOwned(UUID userId, UUID id) {
        String name = Character.toUpperCase(kind.noun().charAt(0)) + kind.noun().substring(1);
        return repository.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException(name + " not found"));
    }

    private String unavailable() {
        return "The " + kind.noun() + " service is unavailable. Please try again later.";
    }

    private void markFailed(UUID id, String error) {
        updateIfUnfinished(id, task -> finish(task, AgentTaskStatus.FAILED, error));
    }

    /**
     * The only way a stored task changes after it was created. Applies the change under a row lock; a
     * finished task never changes again.
     */
    private void updateIfUnfinished(UUID id, Consumer<T> change) {
        transaction.executeWithoutResult(tx -> repository.findForUpdate(id)
                .filter(task -> !task.getStatus().isFinished())
                .ifPresent(change));
    }

    /** Sets the final status and closes the steps that were still open. */
    private void finish(T task, AgentTaskStatus status, String error) {
        task.setStatus(status);
        task.setError(error);

        UnaryOperator<AgentTask.Step> close = switch (status) {
            case COMPLETED -> step -> step.withStatus(AgentTask.Step.Status.COMPLETED);
            case FAILED -> step -> step.status() == AgentTask.Step.Status.RUNNING
                    ? step.withStatus(AgentTask.Step.Status.FAILED) : step;
            default -> step -> step.status() == AgentTask.Step.Status.RUNNING
                    ? step.withStatus(AgentTask.Step.Status.WAITING) : step;
        };
        task.setSteps(task.getSteps().stream().map(close).toList());

        log.info(
                "{} {} {}{}",
                kind.noun(),
                task.getId(),
                status.value(),
                error == null ? "" : ": " + error
        );
    }
}
