package com.duckutils.agent.repositories;

import com.duckutils.agent.dto.ArtifactVersionResponse;
import com.duckutils.agent.entities.AgentArtifactVersion;
import com.duckutils.agent.entities.ArtifactVersionId;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AgentArtifactVersionRepository extends JpaRepository<AgentArtifactVersion, ArtifactVersionId> {

    Optional<AgentArtifactVersion> findFirstByIdArtifactIdOrderByIdVersionDesc(UUID artifactId);

    /** The kept versions of an artifact, the newest first, with the chat the assistant's ones came from. */
    @Query("""
            select new com.duckutils.agent.dto.ArtifactVersionResponse(
                v.id.version, v.author, v.createdAt, c.id, c.title)
            from AgentArtifactVersion v
            left join AgentConversationMessage m on m.id = v.messageId
            left join AgentConversation c on c.id = m.agentConversationId
            where v.id.artifactId = :artifactId
            order by v.id.version desc
            """)
    List<ArtifactVersionResponse> history(@Param("artifactId") UUID artifactId);

    /**
     * Drops the oldest snapshots of an artifact, keeping the newest {@code keep}. {@code {h-schema}} is the schema of
     * the entities: a native query does not get it by itself.
     */
    @Modifying
    @Query(value = """
            delete from {h-schema}agent_artifact_versions
            where artifact_id = :artifactId
              and version not in (
                select version from {h-schema}agent_artifact_versions
                where artifact_id = :artifactId order by version desc limit :keep)
            """, nativeQuery = true)
    int trim(@Param("artifactId") UUID artifactId, @Param("keep") int keep);
}
