package com.duckutils.agent.repositories;

import com.duckutils.agent.entities.AgentConversationAttachment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AgentConversationAttachmentRepository extends JpaRepository<AgentConversationAttachment, UUID> {

    Optional<AgentConversationAttachment> findByIdAndUserId(UUID id, UUID userId);

    List<AgentConversationAttachment> findByMessageIdInOrderByMessageIdAscPositionAsc(Collection<UUID> messageIds);

    /**
     * Links an attachment of {@code userId} that is not sent yet to a message. Returns 0 when there is no
     * such attachment, so two sends can never take the same one.
     */
    @Modifying
    @Query("update AgentConversationAttachment a set a.messageId = :messageId, a.position = :position "
            + "where a.id = :id and a.userId = :userId and a.messageId is null")
    int link(
            @Param("id") UUID id,
            @Param("userId") UUID userId,
            @Param("messageId") UUID messageId,
            @Param("position") int position
    );

    List<AgentConversationAttachment> findByMessageIdIsNullAndCreatedAtBefore(Instant cutoff);

    /**
     * Paths of the live files of a bucket that no attachment row has any more (the message or conversation
     * was deleted, which removes the row) and that are older than {@code cutoff}.
     */
    @Query(value = """
            select o.path from storage_objects o
            where o.bucket_id = :bucketId and o.is_deleted = false and o.created_at < :cutoff
              and not exists (select 1 from agent_conversation_attachments a where a.storage_path = o.path)
            """, nativeQuery = true)
    List<String> findUnreferencedPaths(@Param("bucketId") UUID bucketId, @Param("cutoff") Instant cutoff);
}
