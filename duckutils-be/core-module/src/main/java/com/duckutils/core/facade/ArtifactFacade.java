package com.duckutils.core.facade;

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

import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

public interface ArtifactFacade {

    ArtifactResponse create(UUID userId, CreateArtifactRequest request);

    List<ArtifactSummaryResponse> list(UUID userId, String query, ArtifactType type, Boolean pinned);

    ArtifactResponse get(UUID userId, UUID id);

    ArtifactResponse save(UUID userId, UUID id, SaveArtifactRequest request);

    ArtifactResponse restore(UUID userId, UUID id, RestoreArtifactRequest request);

    ArtifactSummaryResponse update(UUID userId, UUID id, UpdateArtifactRequest request);

    ArtifactResponse updatePageSettings(UUID userId, UUID id, PageSettings settings);

    void delete(UUID userId, UUID id);

    ArtifactAssetResponse uploadAsset(UUID userId, UUID artifactId, MultipartFile file) throws IOException;

    ArtifactAssetDownload downloadAsset(UUID userId, UUID assetId) throws IOException;

    List<ArtifactConversationResponse> conversationsOf(UUID userId, UUID id);

    List<ArtifactSummaryResponse> ofConversation(UUID userId, UUID conversationId);

    List<ArtifactVersionResponse> history(UUID userId, UUID id);

    /** For the agent: an artifact made while it writes the reply {@code runId}. */
    ArtifactResponse createForRun(UUID runId, CreateArtifactRequest request);

    /** For the agent: reads an artifact of the conversation of the reply {@code runId}. */
    ArtifactResponse getForRun(UUID runId, UUID artifactId);

    /** For the agent: writes new text for an artifact of the conversation of the reply {@code runId}. */
    ArtifactResponse updateForRun(UUID runId, UUID artifactId, UpdateArtifactForRunRequest request);
}
