package com.duckutils.agent.entities;

import com.duckutils.agent.dto.PageSettings;
import com.duckutils.agent.enums.ArtifactType;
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

/**
 * A document (later also a sheet, slides or a design) of a user. It belongs to the user, not to a conversation:
 * any conversation of the user can read and edit it (see {@link AgentConversationArtifact}).
 * <p>
 * It is kept twice: {@code content_text} is what the model reads and writes, {@code content_json} is the editor's
 * own lossless form. {@code json_version} says which version the JSON belongs to: when it is below
 * {@code version} (the model edited the text since), the JSON is stale and the editor starts from the text.
 */
@Entity
@Table(name = "agent_artifacts")
@Getter
@Setter
public class AgentArtifact extends BaseEntity {

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Enumerated(EnumType.STRING)
    @Column(name = "type", nullable = false, length = 10, updatable = false)
    private ArtifactType type;

    @Column(name = "title", nullable = false)
    private String title;

    /** What the model reads and writes (markdown for a document). */
    @Column(name = "content_text", nullable = false, columnDefinition = "text")
    private String contentText = "";

    /** The editor's document; null until the editor has saved it once. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "content_json", columnDefinition = "jsonb")
    private JsonNode contentJson;

    /** The version {@link #contentJson} belongs to. */
    @Column(name = "json_version")
    private Integer jsonVersion;

    /** Goes up on every save: a writer that read an older number is turned away. */
    @Column(name = "version", nullable = false)
    private int version = 1;

    /** The shape of the editor's form for this type. */
    @Column(name = "schema_version", nullable = false)
    private int schemaVersion = 1;

    /** Null until the user sets it. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "page_settings", columnDefinition = "jsonb")
    private PageSettings pageSettings;

    @Column(name = "pinned", nullable = false)
    private boolean pinned;

    /** Where it was made, for "Show chat". It is not an owner and goes null when that conversation is deleted. */
    @Column(name = "origin_conversation_id")
    private UUID originConversationId;

    @Column(name = "last_opened_at")
    private Instant lastOpenedAt;
}
