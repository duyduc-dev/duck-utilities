package com.duckutils.agent.repositories;

import com.duckutils.agent.entities.AgentConversationMessage;
import com.duckutils.agent.enums.MessageStatus;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface AgentConversationMessageRepository extends JpaRepository<AgentConversationMessage, UUID> {

    List<AgentConversationMessage> findByAgentConversationIdOrderBySeqAsc(UUID conversationId);

    /** The newest messages, newest first. */
    List<AgentConversationMessage> findByAgentConversationIdOrderBySeqDesc(UUID conversationId, Limit limit);

    /** The messages just before {@code seq}, newest first. */
    List<AgentConversationMessage> findByAgentConversationIdAndSeqLessThanOrderBySeqDesc(
            UUID conversationId, Long seq, Limit limit);

    boolean existsByAgentConversationIdAndStatus(UUID conversationId, MessageStatus status);

    List<AgentConversationMessage> findByStatusAndUpdatedAtBefore(MessageStatus status, Instant cutoff);

    /** Writes the text so far of a running reply. Returns 0 when it is no longer running. */
    @Modifying
    @Query("update AgentConversationMessage m set m.content = :content, m.updatedAt = :now "
            + "where m.id = :id and m.status = com.duckutils.agent.enums.MessageStatus.RUNNING")
    int saveProgress(@Param("id") UUID id, @Param("content") String content, @Param("now") Instant now);

    /** Ends a running reply. Returns 0 when it is no longer running (or was deleted). */
    @Modifying
    @Query("update AgentConversationMessage m set m.content = :content, m.status = :status, m.error = :error, "
            + "m.updatedAt = :now where m.id = :id "
            + "and m.status = com.duckutils.agent.enums.MessageStatus.RUNNING")
    int finish(
            @Param("id") UUID id,
            @Param("content") String content,
            @Param("status") MessageStatus status,
            @Param("error") String error,
            @Param("now") Instant now
    );
}
