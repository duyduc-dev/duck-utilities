package com.duckutils.agent.services;

import com.duckutils.agent.dto.AgentRunSnapshot;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Tasks of one user; those of others do not exist for them. */
public interface AgentTaskService<R> {

    /** The finished file: the name to download it as, and its path in the result bucket. */
    record ResultFile(String downloadName, String path) {
    }

    List<R> list(UUID userId);

    R get(UUID userId, UUID id);

    R cancel(UUID userId, UUID id);

    R retry(UUID userId, UUID id);

    /** Refused while the task is not completed. */
    ResultFile getResultFile(UUID userId, UUID id);

    /** Asks the agent about unfinished tasks it has not reported on since then. For the scheduler. */
    void syncUnfinished(Instant quietSince);

    /** Copies the state of an agent run into the task. Not tied to a user: for the agent. */
    void updateStatus(UUID id, AgentRunSnapshot run);
}
