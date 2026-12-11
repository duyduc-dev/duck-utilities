package com.duckutils.agent.repositories;

import com.duckutils.agent.entities.AgentConversationMessageArtifact;
import com.duckutils.agent.entities.MessageArtifactId;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

public interface AgentConversationMessageArtifactRepository
        extends JpaRepository<AgentConversationMessageArtifact, MessageArtifactId> {

    @Query("select m from AgentConversationMessageArtifact m where m.id.messageId in :messageIds")
    List<AgentConversationMessageArtifact> findByMessageIds(@Param("messageIds") Collection<java.util.UUID> messageIds);
}
