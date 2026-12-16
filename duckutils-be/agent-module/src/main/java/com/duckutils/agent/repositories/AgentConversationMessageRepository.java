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

    /**
     * The messages of the user's conversations, but {@code excluded}, that are like one of the lower-case patterns,
     * or whose conversation's title is. Newest first; the wildcards of the words are escaped with '\'.
     */
    @Query("""
            select m from AgentConversationMessage m, AgentConversation c
            where c.id = m.agentConversationId and c.userId = :userId and c.id <> :excluded
              and (lower(m.content) like :p1 escape '\\' or lower(m.content) like :p2 escape '\\'
                or lower(m.content) like :p3 escape '\\' or lower(m.content) like :p4 escape '\\'
                or lower(m.content) like :p5 escape '\\' or lower(m.content) like :p6 escape '\\'
                or lower(c.title) like :p1 escape '\\' or lower(c.title) like :p2 escape '\\'
                or lower(c.title) like :p3 escape '\\' or lower(c.title) like :p4 escape '\\'
                or lower(c.title) like :p5 escape '\\' or lower(c.title) like :p6 escape '\\')
            order by m.createdAt desc
            """)
    List<AgentConversationMessage> search(
            @Param("userId") UUID userId,
            @Param("excluded") UUID excluded,
            @Param("p1") String p1,
            @Param("p2") String p2,
            @Param("p3") String p3,
            @Param("p4") String p4,
            @Param("p5") String p5,
            @Param("p6") String p6,
            Limit limit
    );

    /** Removes one message; the database removes what hangs on it. */
    @Modifying
    @Query("delete from AgentConversationMessage m where m.id = :id")
    void remove(@Param("id") UUID id);

    /** Writes the text so far of a running reply. Returns 0 when it is no longer running. */
    @Modifying
    @Query("update AgentConversationMessage m set m.content = :content, m.updatedAt = :now "
            + "where m.id = :id and m.status = com.duckutils.agent.enums.MessageStatus.RUNNING")
    int saveProgress(@Param("id") UUID id, @Param("content") String content, @Param("now") Instant now);

    /** Ends a running reply. Returns 0 when it is no longer running (or was deleted). */
    @Modifying
    @Query("update AgentConversationMessage m set m.content = :content, m.status = :status, m.error = :error, "
            + "m.inputTokens = :inputTokens, m.outputTokens = :outputTokens, m.updatedAt = :now, "
            + "m.completedAt = :now where m.id = :id "
            + "and m.status = com.duckutils.agent.enums.MessageStatus.RUNNING")
    int finish(
            @Param("id") UUID id,
            @Param("content") String content,
            @Param("status") MessageStatus status,
            @Param("error") String error,
            @Param("inputTokens") Long inputTokens,
            @Param("outputTokens") Long outputTokens,
            @Param("now") Instant now
    );

    /** A finished message of an imported conversation, with its own date; the order of the inserts is its order. */
    @Modifying
    @Query(value = """
            insert into {h-schema}agent_conversation_messages
                (id, agent_conversation_id, role, content, status, created_at, updated_at)
            values (:id, :conversationId, :role, :content, 'COMPLETED', :createdAt, :createdAt)
            """, nativeQuery = true)
    void insertImported(
            @Param("id") UUID id,
            @Param("conversationId") UUID conversationId,
            @Param("role") String role,
            @Param("content") String content,
            @Param("createdAt") Instant createdAt
    );
}
