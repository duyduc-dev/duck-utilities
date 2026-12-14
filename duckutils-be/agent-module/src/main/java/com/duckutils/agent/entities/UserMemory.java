package com.duckutils.agent.entities;

import com.duckutils.common.entities.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.util.UUID;

/** One memory document of a user. */
@Entity
@Table(name = "agent_user_memories")
@Getter
@Setter
public class UserMemory extends BaseEntity {

    /** Made by the agent for a document it saved, so that its later changes name the same one. */
    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    /** you, topic, area or person. */
    @Column(name = "category", nullable = false, length = 10)
    private String category;

    /** Unique for the user, whatever its case. */
    @Column(name = "title", nullable = false, length = 80)
    private String title;

    @Column(name = "description", nullable = false, length = 200)
    private String description = "";

    @Column(name = "content", nullable = false, columnDefinition = "text")
    private String content;
}
