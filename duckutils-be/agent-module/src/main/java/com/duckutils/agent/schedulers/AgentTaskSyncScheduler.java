package com.duckutils.agent.schedulers;

import com.duckutils.agent.services.AgentTaskService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * Asks about unfinished tasks the agent has not reported on for the quiet period. This covers an
 * agent that sends no webhook, or has stopped.
 */
@Component
@RequiredArgsConstructor
public class AgentTaskSyncScheduler {

    private final List<AgentTaskService<?>> taskServices;

    @Value("${app.agent-run.webhook-quiet-period}")
    private Duration quietPeriod;

    @Scheduled(fixedDelayString = "${app.agent-run.sync-interval-ms}")
    public void syncUnfinished() {
        Instant quietSince = Instant.now().minus(quietPeriod);
        taskServices.forEach(service -> service.syncUnfinished(quietSince));
    }
}
