package com.duckutils.agent.entities;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

/** The memory settings of one user; a user without a row has the defaults. */
@Entity
@Table(name = "agent_user_memory_settings")
@Getter
@Setter
public class UserMemorySettings {

    @Id
    @Column(name = "user_id")
    private UUID userId;

    @Column(name = "custom_instructions", nullable = false, columnDefinition = "text")
    private String customInstructions = "";

    @Column(name = "search_chats", nullable = false)
    private boolean searchChats = true;

    @Column(name = "generate_memory", nullable = false)
    private boolean generateMemory = true;

    @Column(name = "include_sensitive", nullable = false)
    private boolean includeSensitive = false;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();
}
