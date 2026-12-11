package com.duckutils.agent.entities;

import com.duckutils.agent.enums.ArtifactLinkSource;
import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Instant;

/**
 * The artifacts a conversation may read and edit. Many conversations can use one artifact, and one conversation
 * many. A row is added when a message is sent with the artifact, not when it is only opened.
 */
@Entity
@Table(name = "agent_conversation_artifacts")
@Getter
@Setter
public class AgentConversationArtifact {

    @EmbeddedId
    private ConversationArtifactId id;

    @Enumerated(EnumType.STRING)
    @Column(name = "linked_via", nullable = false, length = 10, updatable = false)
    private ArtifactLinkSource linkedVia;

    @CreationTimestamp
    @Column(name = "linked_at", nullable = false, updatable = false)
    private Instant linkedAt;
}
