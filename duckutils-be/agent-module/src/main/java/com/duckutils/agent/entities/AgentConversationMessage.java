package com.duckutils.agent.entities;

import com.duckutils.agent.enums.MessageRole;
import com.duckutils.agent.enums.MessageStatus;
import com.duckutils.common.entities.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import com.fasterxml.jackson.databind.JsonNode;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.UUID;

/** One message of a conversation. The database orders messages by {@code seq}. */
@Entity
@Table(name = "agent_conversation_messages")
@Getter
@Setter
public class AgentConversationMessage extends BaseEntity {

    /** For an assistant message, also the id of its run on the agent. */
    @Id
    private UUID id;

    @Column(name = "agent_conversation_id", nullable = false, updatable = false)
    private UUID agentConversationId;

    /** Assigned by the database; read messages through a query ordered by it. */
    @Column(name = "seq", insertable = false, updatable = false)
    private Long seq;

    @Enumerated(EnumType.STRING)
    @Column(name = "role", nullable = false, length = 10, updatable = false)
    private MessageRole role;

    @Column(name = "content", nullable = false, columnDefinition = "text")
    private String content = "";

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private MessageStatus status;

    /**
     * The reply this one is being written in place of; set only while it is running. The database clears it when
     * that reply is removed, so it is never written again.
     */
    @Column(name = "replaces_message_id", updatable = false)
    private UUID replacesMessageId;

    /** Assistant messages only. */
    @Column(name = "model_id", length = 100)
    private String modelId;

    @Column(name = "error", columnDefinition = "text")
    private String error;

    /** User messages only: {"artifactId": "...", "selection": "..."}, the document the message was sent about. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "artifact_context", columnDefinition = "jsonb")
    private JsonNode artifactContext;

    /** Assistant messages only: {"question": "...", "options": [...]}, set when the reply ended by asking the user. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "question", columnDefinition = "jsonb")
    private JsonNode question;

    /** Assistant messages only, null when the agent sent no count: the totals of all model calls of the reply. */
    @Column(name = "input_tokens")
    private Long inputTokens;

    @Column(name = "output_tokens")
    private Long outputTokens;

    /** Assistant messages only: when the reply ended, completed or failed. */
    @Column(name = "completed_at")
    private Instant completedAt;
}
