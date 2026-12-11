package com.duckutils.core.facade.impl;

import com.duckutils.agent.dto.ArtifactResponse;
import com.duckutils.agent.dto.ArtifactSummaryResponse;
import com.duckutils.agent.dto.CreateArtifactRequest;
import com.duckutils.agent.dto.SaveArtifactRequest;
import com.duckutils.agent.services.ArtifactService;
import com.duckutils.core.facade.ArtifactFacade;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ArtifactFacadeImpl implements ArtifactFacade {

    private final ArtifactService artifactService;

    @Override
    public ArtifactResponse create(UUID userId, CreateArtifactRequest request) {
        return artifactService.create(userId, request);
    }

    @Override
    public List<ArtifactSummaryResponse> list(UUID userId) {
        return artifactService.list(userId);
    }

    @Override
    public ArtifactResponse get(UUID userId, UUID id) {
        return artifactService.get(userId, id);
    }

    @Override
    public ArtifactResponse save(UUID userId, UUID id, SaveArtifactRequest request) {
        return artifactService.save(userId, id, request);
    }

    @Override
    public ArtifactResponse createForRun(UUID runId, CreateArtifactRequest request) {
        return artifactService.createForRun(runId, request);
    }

    @Override
    public ArtifactResponse getForRun(UUID runId, UUID artifactId) {
        return artifactService.getForRun(runId, artifactId);
    }
}
