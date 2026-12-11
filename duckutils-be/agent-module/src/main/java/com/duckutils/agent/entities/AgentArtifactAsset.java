package com.duckutils.agent.entities;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Instant;
import java.util.UUID;

/** An image in an artifact. The bytes are in the artifact-assets bucket at {@code storagePath}. */
@Entity
@Table(name = "agent_artifact_assets")
@Getter
@Setter
public class AgentArtifactAsset {

    @Id
    private UUID id;

    @Column(name = "artifact_id", nullable = false, updatable = false)
    private UUID artifactId;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    /** The name the user gave the file. */
    @Column(name = "file_name", nullable = false, updatable = false)
    private String fileName;

    /** Found from the content of the file. */
    @Column(name = "content_type", nullable = false, length = 100, updatable = false)
    private String contentType;

    @Column(name = "size_bytes", nullable = false, updatable = false)
    private long sizeBytes;

    /** Where the file is in the artifact-assets bucket: {id}.{ext}. */
    @Column(name = "storage_path", nullable = false, updatable = false)
    private String storagePath;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;
}
