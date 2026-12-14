package com.duckutils.agent.schedulers;

import com.duckutils.agent.services.MemoryService;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Removes memory versions that are too old to be restored. */
@Component
@RequiredArgsConstructor
public class MemoryVersionScheduler {

    private final MemoryService memories;

    @Scheduled(fixedDelayString = "${app.memory.version-cleanup-interval-ms:86400000}")
    public void dropOldVersions() {
        memories.dropOldVersions();
    }
}
