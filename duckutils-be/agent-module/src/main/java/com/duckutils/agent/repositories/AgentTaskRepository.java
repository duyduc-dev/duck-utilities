package com.duckutils.agent.repositories;

import com.duckutils.agent.entities.AgentTask;
import com.duckutils.agent.entities.AgentTaskStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.NoRepositoryBean;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@NoRepositoryBean
public interface AgentTaskRepository<T extends AgentTask> extends JpaRepository<T, UUID> {

    List<T> findByUserIdOrderByCreatedAtDesc(UUID userId);

    Optional<T> findByIdAndUserId(UUID id, UUID userId);

    long countByUserId(UUID userId);

    @Query("SELECT t.id FROM #{#entityName} t WHERE t.status IN :statuses AND t.lastContactAt < :before")
    List<UUID> findIdsNotHeardFrom(
            @Param("statuses") Collection<AgentTaskStatus> statuses,
            @Param("before") Instant before
    );

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT t FROM #{#entityName} t WHERE t.id = :id")
    Optional<T> findForUpdate(@Param("id") UUID id);

    /** A bulk update, so that updatedAt only moves when something visible changes. */
    @Modifying
    @Transactional
    @Query("UPDATE #{#entityName} t SET t.lastContactAt = :now WHERE t.id = :id")
    void touch(@Param("id") UUID id, @Param("now") Instant now);
}
