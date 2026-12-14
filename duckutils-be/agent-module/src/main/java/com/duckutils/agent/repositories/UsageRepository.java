package com.duckutils.agent.repositories;

import com.duckutils.agent.entities.AgentConversation;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.UUID;

/**
 * Counts over what a user has. Deleted things have no rows, so they are not counted. {@code {h-schema}} is the
 * schema of the entities. Chats imported from another assistant are left out, with their messages.
 */
public interface UsageRepository extends Repository<AgentConversation, UUID> {

    /** How many rows since each of three moments; {@code month} is the earliest. */
    interface Counts {
        long getToday();

        long getWeek();

        long getMonth();
    }

    @Query(value = """
            select count(*) filter (where created_at >= :today) as today,
                   count(*) filter (where created_at >= :week) as week,
                   count(*) as month
            from {h-schema}agent_conversations
            where user_id = :userId and import_source is null and created_at >= :month
            """, nativeQuery = true)
    Counts chats(
            @Param("userId") UUID userId,
            @Param("today") Instant today,
            @Param("week") Instant week,
            @Param("month") Instant month
    );

    @Query(value = """
            select count(*) filter (where m.created_at >= :today) as today,
                   count(*) filter (where m.created_at >= :week) as week,
                   count(*) as month
            from {h-schema}agent_conversation_messages m
            join {h-schema}agent_conversations c on c.id = m.agent_conversation_id
            where c.user_id = :userId and c.import_source is null and m.role = 'USER' and m.created_at >= :month
            """, nativeQuery = true)
    Counts messages(
            @Param("userId") UUID userId,
            @Param("today") Instant today,
            @Param("week") Instant week,
            @Param("month") Instant month
    );

    @Query(value = """
            select count(*) filter (where created_at >= :today) as today,
                   count(*) filter (where created_at >= :week) as week,
                   count(*) as month
            from {h-schema}agent_artifacts
            where user_id = :userId and created_at >= :month
            """, nativeQuery = true)
    Counts documents(
            @Param("userId") UUID userId,
            @Param("today") Instant today,
            @Param("week") Instant week,
            @Param("month") Instant month
    );

    /**
     * Chat attachments and document images by their rows; the PDFs of translations and conversions, which only
     * name their files, and the uploaded avatar, by the stored objects of the given buckets. A retry shares its
     * source file, hence the union.
     */
    @Query(value = """
            select cast(
                coalesce((select sum(size_bytes) from {h-schema}agent_conversation_attachments
                          where user_id = :userId), 0)
                + coalesce((select sum(size_bytes) from {h-schema}agent_artifact_assets
                            where user_id = :userId), 0)
                + coalesce((select sum(o.size_bytes)
                            from {h-schema}storage_objects o
                            join {h-schema}storage_buckets b on b.id = o.bucket_id
                            where o.is_deleted = false and (b.name, o.path) in (
                                select :translationSources, source_path
                                from {h-schema}pdf_translations where user_id = :userId
                                union
                                select :translationResults, result_path
                                from {h-schema}pdf_translations where user_id = :userId
                                union
                                select :wordSources, source_path
                                from {h-schema}pdf_to_word_conversions where user_id = :userId
                                union
                                select :wordResults, result_path
                                from {h-schema}pdf_to_word_conversions where user_id = :userId
                                union
                                select :avatars, replace(avatar_url, :avatarUrlPrefix, '')
                                from {h-schema}users where id = :userId)), 0)
                as bigint)
            """, nativeQuery = true)
    long storageBytes(
            @Param("userId") UUID userId,
            @Param("translationSources") String translationSources,
            @Param("translationResults") String translationResults,
            @Param("wordSources") String wordSources,
            @Param("wordResults") String wordResults,
            @Param("avatars") String avatars,
            @Param("avatarUrlPrefix") String avatarUrlPrefix
    );
}
