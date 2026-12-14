package com.duckutils.agent.entities;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

/** What a memory document held before an update or a delete. */
@Entity
@Table(name = "agent_user_memory_versions")
@Getter
@Setter
public class UserMemoryVersion {

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Column(name = "memory_id", nullable = false, updatable = false)
    private UUID memoryId;

    @Column(name = "category", nullable = false, length = 10)
    private String category;

    @Column(name = "title", nullable = false, length = 80)
    private String title;

    @Column(name = "description", nullable = false, length = 200)
    private String description = "";

    @Column(name = "content", nullable = false, columnDefinition = "text")
    private String content;

    @Column(name = "replaced_at", nullable = false, updatable = false)
    private Instant replacedAt = Instant.now();
}
