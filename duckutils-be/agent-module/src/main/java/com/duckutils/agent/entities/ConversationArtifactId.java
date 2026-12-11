package com.duckutils.agent.entities;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import lombok.AllArgsConstructor;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.io.Serializable;
import java.util.UUID;

@Embeddable
@Getter
@NoArgsConstructor
@AllArgsConstructor
@EqualsAndHashCode
public class ConversationArtifactId implements Serializable {

    @Column(name = "agent_conversation_id", nullable = false, updatable = false)
    private UUID conversationId;

    @Column(name = "artifact_id", nullable = false, updatable = false)
    private UUID artifactId;
}
