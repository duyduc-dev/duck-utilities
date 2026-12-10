package com.duckutils.agent.entities;

import com.duckutils.agent.enums.AttachmentKind;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Instant;
import java.util.UUID;

/**
 * A file attached to a user message. {@code messageId} is null from the upload until the message is sent.
 * The bytes are in the chat-attachments bucket at {@code storagePath}.
 */
@Entity
@Table(name = "agent_conversation_attachments")
@Getter
@Setter
public class AgentConversationAttachment {

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Column(name = "message_id")
    private UUID messageId;

    /** The name the user gave the file. */
    @Column(name = "file_name", nullable = false, updatable = false)
    private String fileName;

    /** Found from the content of the file. */
    @Column(name = "content_type", nullable = false, length = 100, updatable = false)
    private String contentType;

    @Column(name = "size_bytes", nullable = false, updatable = false)
    private long sizeBytes;

    /** Where the file is in the chat-attachments bucket: {id}.{ext}. */
    @Column(name = "storage_path", nullable = false, updatable = false)
    private String storagePath;

    @Enumerated(EnumType.STRING)
    @Column(name = "kind", nullable = false, length = 10, updatable = false)
    private AttachmentKind kind;

    @Column(name = "position", nullable = false)
    private int position;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;
}
