package com.duckutils.agent.repositories;

import com.duckutils.agent.dto.ArtifactConversationResponse;
import com.duckutils.agent.entities.AgentConversationArtifact;
import com.duckutils.agent.entities.ConversationArtifactId;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface AgentConversationArtifactRepository
        extends JpaRepository<AgentConversationArtifact, ConversationArtifactId> {

    /**
     * Lets a conversation use an artifact. The first way it was linked is kept: linking twice does nothing, and
     * two messages sending the same artifact at once cannot fail on the primary key.
     * {@code {h-schema}} is the schema of the entities: a native query does not get it by itself.
     */
    @Modifying
    @Query(value = """
            insert into {h-schema}agent_conversation_artifacts (agent_conversation_id, artifact_id, linked_via)
            values (:conversationId, :artifactId, :linkedVia)
            on conflict do nothing
            """, nativeQuery = true)
    int link(
            @Param("conversationId") UUID conversationId,
            @Param("artifactId") UUID artifactId,
            @Param("linkedVia") String linkedVia
    );

    long countByIdArtifactId(UUID artifactId);

    /** The links of a conversation: the artifacts it may read and edit. */
    List<AgentConversationArtifact> findByIdConversationId(UUID conversationId);

    /** The conversations of {@code userId} that use the artifact, the latest link first. */
    @Query("""
            select new com.duckutils.agent.dto.ArtifactConversationResponse(c.id, c.title, l.linkedAt)
            from AgentConversationArtifact l, AgentConversation c
            where l.id.artifactId = :artifactId and c.id = l.id.conversationId and c.userId = :userId
            order by l.linkedAt desc
            """)
    List<ArtifactConversationResponse> findConversations(
            @Param("artifactId") UUID artifactId,
            @Param("userId") UUID userId
    );
}
