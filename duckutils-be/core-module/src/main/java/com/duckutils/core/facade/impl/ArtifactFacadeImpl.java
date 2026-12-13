package com.duckutils.core.facade.impl;

import com.duckutils.agent.dto.ArtifactAssetDownload;
import com.duckutils.agent.dto.ArtifactAssetResponse;
import com.duckutils.agent.dto.ArtifactConversationResponse;
import com.duckutils.agent.dto.ArtifactResponse;
import com.duckutils.agent.dto.ArtifactSummaryResponse;
import com.duckutils.agent.dto.ArtifactVersionResponse;
import com.duckutils.agent.dto.CreateArtifactRequest;
import com.duckutils.agent.dto.PageSettings;
import com.duckutils.agent.dto.RestoreArtifactRequest;
import com.duckutils.agent.dto.SaveArtifactRequest;
import com.duckutils.agent.dto.UpdateArtifactForRunRequest;
import com.duckutils.agent.dto.UpdateArtifactRequest;
import com.duckutils.agent.enums.ArtifactType;
import com.duckutils.agent.services.ArtifactAssetService;
import com.duckutils.agent.services.ArtifactService;
import com.duckutils.core.facade.ArtifactFacade;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ArtifactFacadeImpl implements ArtifactFacade {

    private final ArtifactService artifactService;
    private final ArtifactAssetService artifactAssetService;

    @Override
    public ArtifactResponse create(UUID userId, CreateArtifactRequest request) {
        return artifactService.create(userId, request);
    }

    @Override
    public List<ArtifactSummaryResponse> list(UUID userId, String query, ArtifactType type, Boolean pinned) {
        return artifactService.list(userId, query, type, pinned);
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
    public ArtifactSummaryResponse update(UUID userId, UUID id, UpdateArtifactRequest request) {
        return artifactService.update(userId, id, request);
    }

    @Override
    public ArtifactResponse updatePageSettings(UUID userId, UUID id, PageSettings settings) {
        return artifactService.updatePageSettings(userId, id, settings);
    }

    @Override
    public void delete(UUID userId, UUID id) {
        // the image files first: the rows go with the artifact, and then nothing would name the files
        artifactAssetService.deleteFilesOf(userId, id);
        artifactService.delete(userId, id);
    }

    @Override
    public ArtifactAssetResponse uploadAsset(UUID userId, UUID artifactId, MultipartFile file) throws IOException {
        return artifactAssetService.upload(userId, artifactId, file);
    }

    @Override
    public ArtifactAssetDownload downloadAsset(UUID userId, UUID assetId) throws IOException {
        return artifactAssetService.download(userId, assetId);
    }

    @Override
    public List<ArtifactConversationResponse> conversationsOf(UUID userId, UUID id) {
        return artifactService.conversationsOf(userId, id);
    }

    @Override
    public ArtifactResponse createForRun(UUID runId, CreateArtifactRequest request) {
        return artifactService.createForRun(runId, request);
    }

    @Override
    public List<ArtifactVersionResponse> history(UUID userId, UUID id) {
        return artifactService.history(userId, id);
    }

    @Override
    public List<ArtifactSummaryResponse> ofConversation(UUID userId, UUID conversationId) {
        return artifactService.ofConversation(userId, conversationId);
    }

    @Override
    public ArtifactResponse restore(UUID userId, UUID id, RestoreArtifactRequest request) {
        return artifactService.restore(userId, id, request);
    }

    @Override
    public ArtifactResponse updateForRun(UUID runId, UUID artifactId, UpdateArtifactForRunRequest request) {
        return artifactService.updateForRun(runId, artifactId, request);
    }

    @Override
    public ArtifactResponse getForRun(UUID runId, UUID artifactId) {
        return artifactService.getForRun(runId, artifactId);
    }
}
