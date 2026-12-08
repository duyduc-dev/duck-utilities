package com.duckutils.agent.service.pdftranslation;

import com.duckutils.agent.entities.PdfTranslation;
import com.duckutils.agent.repository.PdfTranslationRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;
import java.util.function.Consumer;

/** The only way a stored translation changes after it was created. */
@Component
@RequiredArgsConstructor
public class PdfTranslationStore {

    private final PdfTranslationRepository repository;

    /** Applies the change under a row lock. A finished translation never changes again. */
    @Transactional
    public void updateIfActive(UUID id, Consumer<PdfTranslation> change) {
        repository.findForUpdate(id)
                .filter(translation -> translation.getStatus().isActive())
                .ifPresent(change);
    }
}
