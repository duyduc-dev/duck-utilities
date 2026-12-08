package com.duckutils.agent.schedulers;

import com.duckutils.agent.entities.PdfTranslationStatus;
import com.duckutils.agent.repositories.PdfTranslationRepository;
import com.duckutils.agent.services.PdfTranslationService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Keeps unfinished translations up to date, whether or not a client is looking. */
@Component
@RequiredArgsConstructor
@Slf4j
public class PdfTranslationSyncScheduler {

    private final PdfTranslationRepository repository;
    private final PdfTranslationService translationService;

    @Scheduled(fixedDelayString = "${app.pdf-translation.sync-interval-ms}")
    public void syncUnfinished() {
        repository.findIdsByStatus(PdfTranslationStatus.UNFINISHED).forEach(id -> {
            try {
                translationService.syncStatusFromAgent(id);
            } catch (RuntimeException e) {
                log.warn("Could not sync translation {}: {}", id, e.toString());
            }
        });
    }
}
