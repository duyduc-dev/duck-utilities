package com.duckutils.agent.repositories;

import com.duckutils.agent.entities.AgentConversation;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AgentConversationRepository extends JpaRepository<AgentConversation, UUID> {

    Optional<AgentConversation> findByIdAndUserId(UUID id, UUID userId);

    List<AgentConversation> findByUserIdOrderByUpdatedAtDesc(UUID userId);

    long countByUserId(UUID userId);

    /** {@code pattern} is a lower-case LIKE pattern whose wildcards the caller has escaped with '\'. */
    @Query("""
            select c from AgentConversation c
            where c.userId = :userId and lower(c.title) like :pattern escape '\\'
            order by c.updatedAt desc
            """)
    List<AgentConversation> searchByTitle(@Param("userId") UUID userId, @Param("pattern") String pattern);

    /**
     * The conversations that come after the one with this date and id, newest first and by id among equal dates.
     * {@code pattern} is as for {@code searchByTitle}.
     */
    @Query("""
            select c from AgentConversation c
            where c.userId = :userId and lower(c.title) like :pattern escape '\\'
              and (c.updatedAt < :updatedAt or (c.updatedAt = :updatedAt and c.id < :id))
            order by c.updatedAt desc, c.id desc
            """)
    List<AgentConversation> findPageAfter(
            @Param("userId") UUID userId,
            @Param("pattern") String pattern,
            @Param("updatedAt") Instant updatedAt,
            @Param("id") UUID id,
            Limit limit
    );

    /**
     * Inserts an imported conversation with its own dates, unless the user already has this external one: then 0.
     * An insert running at the same time is waited for. {@code {h-schema}} is the schema of the entities.
     */
    @Modifying
    @Query(value = """
            insert into {h-schema}agent_conversations
                (id, user_id, title, created_at, updated_at, import_source, external_id)
            values (:id, :userId, :title, :createdAt, :updatedAt, :source, :externalId)
            on conflict (user_id, import_source, external_id) where external_id is not null do nothing
            """, nativeQuery = true)
    int insertImported(
            @Param("id") UUID id,
            @Param("userId") UUID userId,
            @Param("title") String title,
            @Param("createdAt") Instant createdAt,
            @Param("updatedAt") Instant updatedAt,
            @Param("source") String source,
            @Param("externalId") String externalId
    );

    @Query(value = """
            select id from {h-schema}agent_conversations
            where user_id = :userId and import_source = :source and external_id = :externalId
            """, nativeQuery = true)
    Optional<UUID> findImportedId(
            @Param("userId") UUID userId,
            @Param("source") String source,
            @Param("externalId") String externalId
    );

    @Modifying
    @Query("update AgentConversation c set c.updatedAt = :now where c.id = :id")
    int touch(@Param("id") UUID id, @Param("now") Instant now);

    /**
     * Sets the title only while the stored title is still {@code defaultTitle} (the default one, or the temporary
     * one a caller set), so a title never replaces another, such as one the user typed.
     */
    @Modifying
    @Query("update AgentConversation c set c.title = :title, c.updatedAt = :now "
            + "where c.id = :id and c.title = :defaultTitle")
    int setTitleIfDefault(
            @Param("id") UUID id,
            @Param("title") String title,
            @Param("defaultTitle") String defaultTitle,
            @Param("now") Instant now
    );
}
