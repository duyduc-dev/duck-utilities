package com.duckutils.agent.repositories;

import com.duckutils.agent.entities.AgentArtifactVersion;
import com.duckutils.agent.entities.ArtifactVersionId;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;
import java.util.UUID;

public interface AgentArtifactVersionRepository extends JpaRepository<AgentArtifactVersion, ArtifactVersionId> {

    Optional<AgentArtifactVersion> findFirstByIdArtifactIdOrderByIdVersionDesc(UUID artifactId);

    /** Drops the oldest snapshots of an artifact, keeping the newest {@code keep}. */
    @Modifying
    @Query(value = """
            delete from agent_artifact_versions
            where artifact_id = :artifactId
              and version not in (
                select version from agent_artifact_versions
                where artifact_id = :artifactId order by version desc limit :keep)
            """, nativeQuery = true)
    int trim(@Param("artifactId") UUID artifactId, @Param("keep") int keep);
}
