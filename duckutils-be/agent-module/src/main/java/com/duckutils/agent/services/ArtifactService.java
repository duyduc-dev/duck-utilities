package com.duckutils.agent.services;

import com.duckutils.agent.dto.ArtifactRefResponse;
import com.duckutils.agent.dto.ArtifactResponse;
import com.duckutils.agent.dto.ArtifactSummaryResponse;
import com.duckutils.agent.dto.CreateArtifactRequest;
import com.duckutils.agent.dto.SaveArtifactRequest;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The artifacts of a user. The calls with a user id are scoped to that user: another user's artifact is "not found".
 * The calls with a run id are for the agent: a run is the reply being written, and it may only use the artifacts of
 * its own conversation.
 */
public interface ArtifactService {

    /** Largest content of an artifact, in bytes of UTF-8. */
    int MAX_CONTENT_BYTES = 200 * 1024;

    /** Largest editor document, in bytes of JSON: it is several times the text it comes from. */
    int MAX_JSON_BYTES = 1024 * 1024;

    /** How many snapshots of an artifact are kept. */
    int MAX_SNAPSHOTS = 50;

    /** A blank artifact (or one with the given content) made by the user. */
    ArtifactResponse create(UUID userId, CreateArtifactRequest request);

    /** Newest change first. */
    List<ArtifactSummaryResponse> list(UUID userId);

    /** Opens the artifact: it counts as opened now. */
    ArtifactResponse get(UUID userId, UUID id);

    /**
     * Saves what the user edited. The version goes up by one and both forms of the content are replaced.
     *
     * @throws com.duckutils.common.exceptions.ApiException with 409 when {@code expectedVersion} is not the current
     *                                                      version: someone else saved in between
     */
    ArtifactResponse save(UUID userId, UUID id, SaveArtifactRequest request);

    /**
     * An artifact made by the assistant while it writes the reply {@code runId}. The artifact belongs to the user of
     * that conversation, is linked to the conversation, and is recorded on the reply.
     *
     * @throws com.duckutils.common.exceptions.ForbiddenException when the run is not a reply being written
     */
    ArtifactResponse createForRun(UUID runId, CreateArtifactRequest request);

    /**
     * Reads an artifact for the reply {@code runId}.
     *
     * @throws com.duckutils.common.exceptions.ForbiddenException when the run is not a reply being written, or the
     *                                                            artifact is not linked to its conversation
     */
    ArtifactResponse getForRun(UUID runId, UUID artifactId);

    /** The artifacts each of the replies made or changed, by message id. Replies with none are left out. */
    Map<UUID, List<ArtifactRefResponse>> ofMessages(Collection<UUID> messageIds);
}
