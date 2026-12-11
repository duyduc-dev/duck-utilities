package com.duckutils.core.facade;

import com.duckutils.agent.dto.ArtifactResponse;
import com.duckutils.agent.dto.ArtifactSummaryResponse;
import com.duckutils.agent.dto.CreateArtifactRequest;
import com.duckutils.agent.dto.SaveArtifactRequest;

import java.util.List;
import java.util.UUID;

public interface ArtifactFacade {

    ArtifactResponse create(UUID userId, CreateArtifactRequest request);

    List<ArtifactSummaryResponse> list(UUID userId);

    ArtifactResponse get(UUID userId, UUID id);

    ArtifactResponse save(UUID userId, UUID id, SaveArtifactRequest request);

    /** For the agent: an artifact made while it writes the reply {@code runId}. */
    ArtifactResponse createForRun(UUID runId, CreateArtifactRequest request);

    /** For the agent: reads an artifact of the conversation of the reply {@code runId}. */
    ArtifactResponse getForRun(UUID runId, UUID artifactId);
}
