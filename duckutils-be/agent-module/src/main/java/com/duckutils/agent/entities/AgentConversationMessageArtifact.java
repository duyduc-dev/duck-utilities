package com.duckutils.agent.entities;

import com.duckutils.agent.enums.ArtifactAction;
import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

/** What a reply did to an artifact, and the versions around it. It is the card in the reply, and Retry's baseline. */
@Entity
@Table(name = "agent_conversation_message_artifacts")
@Getter
@Setter
public class AgentConversationMessageArtifact {

    @EmbeddedId
    private MessageArtifactId id;

    @Enumerated(EnumType.STRING)
    @Column(name = "action", nullable = false, length = 10)
    private ArtifactAction action;

    /** Null when the reply created the artifact. */
    @Column(name = "version_before")
    private Integer versionBefore;

    @Column(name = "version_after", nullable = false)
    private int versionAfter;
}
