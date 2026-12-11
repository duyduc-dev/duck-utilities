package com.duckutils.agent.entities;

import com.duckutils.agent.enums.ArtifactAuthor;
import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import com.fasterxml.jackson.databind.JsonNode;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.UUID;

/** A snapshot of an artifact, for its history and for Undo. Not every save makes one, so numbers have gaps. */
@Entity
@Table(name = "agent_artifact_versions")
@Getter
@Setter
public class AgentArtifactVersion {

    @EmbeddedId
    private ArtifactVersionId id;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "content_json", columnDefinition = "jsonb", updatable = false)
    private JsonNode contentJson;

    @Column(name = "content_text", nullable = false, columnDefinition = "text", updatable = false)
    private String contentText;

    @Enumerated(EnumType.STRING)
    @Column(name = "author", nullable = false, length = 10, updatable = false)
    private ArtifactAuthor author;

    /** The reply that wrote it, when the assistant did. */
    @Column(name = "message_id", updatable = false)
    private UUID messageId;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;
}
