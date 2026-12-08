package com.duckutils.agent.repositories;

import com.duckutils.agent.entities.PdfTranslation;
import com.duckutils.agent.entities.PdfTranslationStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PdfTranslationRepository extends JpaRepository<PdfTranslation, UUID> {

    List<PdfTranslation> findByUserIdOrderByCreatedAtDesc(UUID userId);

    Optional<PdfTranslation> findByIdAndUserId(UUID id, UUID userId);

    @Query("SELECT t.id FROM PdfTranslation t WHERE t.status IN :statuses AND t.lastContactAt < :before")
    List<UUID> findIdsNotHeardFrom(
            @Param("statuses") Collection<PdfTranslationStatus> statuses,
            @Param("before") Instant before
    );

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT t FROM PdfTranslation t WHERE t.id = :id")
    Optional<PdfTranslation> findForUpdate(@Param("id") UUID id);

    /** A bulk update, so that updatedAt only moves when something visible changes. */
    @Modifying
    @Transactional
    @Query("UPDATE PdfTranslation t SET t.lastContactAt = :now WHERE t.id = :id")
    void touch(@Param("id") UUID id, @Param("now") Instant now);
}
