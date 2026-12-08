package com.duckutils.agent.schedulers;

import com.duckutils.agent.entities.PdfTranslationStatus;
import com.duckutils.agent.repositories.PdfTranslationRepository;
import com.duckutils.agent.services.PdfTranslationService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;

/**
 * Asks about unfinished translations the agent has not reported on for the quiet period. This covers
 * an agent that sends no webhook, or has stopped.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class PdfTranslationSyncScheduler {

    private final PdfTranslationRepository repository;
    private final PdfTranslationService translationService;

    @Value("${app.pdf-translation.webhook-quiet-period}")
    private Duration quietPeriod;

    @Scheduled(fixedDelayString = "${app.pdf-translation.sync-interval-ms}")
    public void syncUnfinished() {
        Instant quietSince = Instant.now().minus(quietPeriod);
        repository.findIdsNotHeardFrom(PdfTranslationStatus.UNFINISHED, quietSince).forEach(id -> {
            try {
                translationService.syncStatusFromAgent(id);
            } catch (RuntimeException e) {
                log.warn("Could not sync translation {}: {}", id, e.toString());
            }
        });
    }
}
