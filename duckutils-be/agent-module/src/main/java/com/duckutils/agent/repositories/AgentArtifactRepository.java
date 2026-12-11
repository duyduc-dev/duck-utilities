package com.duckutils.agent.repositories;

import com.duckutils.agent.entities.AgentArtifact;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AgentArtifactRepository extends JpaRepository<AgentArtifact, UUID> {

    Optional<AgentArtifact> findByIdAndUserId(UUID id, UUID userId);

    /** Holds the row until the transaction ends, so two saves of one artifact run one after the other. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from AgentArtifact a where a.id = :id and a.userId = :userId")
    Optional<AgentArtifact> lockByIdAndUserId(@Param("id") UUID id, @Param("userId") UUID userId);

    List<AgentArtifact> findByUserIdOrderByUpdatedAtDesc(UUID userId);

    List<AgentArtifact> findByIdIn(Collection<UUID> ids);

    /** Marks an artifact of {@code userId} as opened now. */
    @Modifying
    @Query("update AgentArtifact a set a.lastOpenedAt = :now where a.id = :id and a.userId = :userId")
    int markOpened(@Param("id") UUID id, @Param("userId") UUID userId, @Param("now") Instant now);
}
