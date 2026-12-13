package com.duckutils.agent.repositories;

import com.duckutils.agent.dto.ArtifactSummaryResponse;
import com.duckutils.agent.dto.PageSettings;
import com.duckutils.agent.entities.AgentArtifact;
import com.duckutils.agent.enums.ArtifactType;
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

    /**
     * The library of a user, without loading the content: only the start of the text. {@code type} and
     * {@code pattern} are left out of the filter when null; {@code pattern} is a lower-case LIKE pattern whose
     * wildcards the caller has escaped with '\\'.
     */
    @Query("""
            select new com.duckutils.agent.dto.ArtifactSummaryResponse(
                a.id, a.type, a.title, a.version, a.pinned, a.updatedAt, a.lastOpenedAt,
                substring(a.contentText, 1, 300),
                (select count(l) from AgentConversationArtifact l where l.id.artifactId = a.id))
            from AgentArtifact a
            where a.userId = :userId
              and (:type is null or a.type = :type)
              and (:pinnedOnly = false or a.pinned = true)
              and (:pattern is null or lower(a.title) like :pattern escape '\\')
            order by a.lastOpenedAt desc nulls last, a.updatedAt desc
            """)
    List<ArtifactSummaryResponse> search(
            @Param("userId") UUID userId,
            @Param("type") ArtifactType type,
            @Param("pinnedOnly") boolean pinnedOnly,
            @Param("pattern") String pattern
    );

    /** The artifacts linked to a conversation of the user, newest change first. */
    @Query("""
            select new com.duckutils.agent.dto.ArtifactSummaryResponse(
                a.id, a.type, a.title, a.version, a.pinned, a.updatedAt, a.lastOpenedAt,
                substring(a.contentText, 1, 300),
                (select count(l) from AgentConversationArtifact l where l.id.artifactId = a.id))
            from AgentArtifact a
            where a.userId = :userId
              and a.id in (select c.id.artifactId from AgentConversationArtifact c
                           where c.id.conversationId = :conversationId)
            order by a.updatedAt desc
            """)
    List<ArtifactSummaryResponse> findOfConversation(
            @Param("userId") UUID userId,
            @Param("conversationId") UUID conversationId
    );

    List<AgentArtifact> findByIdIn(Collection<UUID> ids);

    /**
     * Changes the title without touching {@code updated_at} or the version: an open editor keeps saving against
     * the version it read.
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update AgentArtifact a set a.title = :title where a.id = :id and a.userId = :userId")
    int setTitle(@Param("id") UUID id, @Param("userId") UUID userId, @Param("title") String title);

    /** Pins or unpins without touching {@code updated_at} or the version. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update AgentArtifact a set a.pinned = :pinned where a.id = :id and a.userId = :userId")
    int setPinned(@Param("id") UUID id, @Param("userId") UUID userId, @Param("pinned") boolean pinned);

    /** Sets the page layout without touching {@code updated_at} or the version. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update AgentArtifact a set a.pageSettings = :settings where a.id = :id and a.userId = :userId")
    int setPageSettings(@Param("id") UUID id, @Param("userId") UUID userId, @Param("settings") PageSettings settings);

    /** Marks an artifact of {@code userId} as opened now. */
    @Modifying
    @Query("update AgentArtifact a set a.lastOpenedAt = :now where a.id = :id and a.userId = :userId")
    int markOpened(@Param("id") UUID id, @Param("userId") UUID userId, @Param("now") Instant now);
}
