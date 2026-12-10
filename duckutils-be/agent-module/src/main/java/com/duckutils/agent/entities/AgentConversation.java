package com.duckutils.agent.entities;

import com.duckutils.common.entities.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.util.UUID;

/** A conversation of one user. Its messages are {@link AgentConversationMessage}s. */
@Entity
@Table(name = "agent_conversations")
@Getter
@Setter
public class AgentConversation extends BaseEntity {

    public static final String DEFAULT_TITLE = "New chat";

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Column(name = "title", nullable = false)
    private String title = DEFAULT_TITLE;
}
