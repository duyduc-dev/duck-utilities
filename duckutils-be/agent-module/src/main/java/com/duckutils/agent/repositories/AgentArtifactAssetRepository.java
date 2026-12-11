package com.duckutils.agent.repositories;

import com.duckutils.agent.entities.AgentArtifactAsset;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AgentArtifactAssetRepository extends JpaRepository<AgentArtifactAsset, UUID> {

    Optional<AgentArtifactAsset> findByIdAndUserId(UUID id, UUID userId);

    List<AgentArtifactAsset> findByArtifactId(UUID artifactId);

    long countByArtifactId(UUID artifactId);
}
