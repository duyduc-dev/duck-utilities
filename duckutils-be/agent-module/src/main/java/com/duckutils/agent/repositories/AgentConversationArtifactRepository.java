package com.duckutils.agent.repositories;

import com.duckutils.agent.entities.AgentConversationArtifact;
import com.duckutils.agent.entities.ConversationArtifactId;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.UUID;

public interface AgentConversationArtifactRepository
        extends JpaRepository<AgentConversationArtifact, ConversationArtifactId> {

    /**
     * Lets a conversation use an artifact. The first way it was linked is kept: linking twice does nothing, and
     * two messages sending the same artifact at once cannot fail on the primary key.
     */
    @Modifying
    @Query(value = """
            insert into agent_conversation_artifacts (agent_conversation_id, artifact_id, linked_via)
            values (:conversationId, :artifactId, :linkedVia)
            on conflict do nothing
            """, nativeQuery = true)
    int link(
            @Param("conversationId") UUID conversationId,
            @Param("artifactId") UUID artifactId,
            @Param("linkedVia") String linkedVia
    );
}
