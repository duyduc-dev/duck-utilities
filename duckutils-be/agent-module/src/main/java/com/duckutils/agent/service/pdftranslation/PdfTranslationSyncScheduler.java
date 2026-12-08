package com.duckutils.agent.service.pdftranslation;

import com.duckutils.agent.entities.PdfTranslationStatus;
import com.duckutils.agent.repository.PdfTranslationRepository;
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
    private final PdfTranslationSynchronizer synchronizer;

    @Scheduled(fixedDelayString = "${app.pdf-translation.sync-interval-ms}")
    public void syncActive() {
        repository.findIdsByStatus(PdfTranslationStatus.ACTIVE).forEach(id -> {
            try {
                synchronizer.sync(id);
            } catch (RuntimeException e) {
                log.warn("Could not sync translation {}: {}", id, e.toString());
            }
        });
    }
}
