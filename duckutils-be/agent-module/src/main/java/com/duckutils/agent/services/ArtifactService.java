package com.duckutils.agent.services;

import com.duckutils.agent.dto.ArtifactContextRequest;
import com.duckutils.agent.dto.ArtifactConversationResponse;
import com.duckutils.agent.dto.ArtifactRefResponse;
import com.duckutils.agent.dto.ArtifactResponse;
import com.duckutils.agent.dto.ArtifactSummaryResponse;
import com.duckutils.agent.dto.ArtifactVersionResponse;
import com.duckutils.agent.dto.CreateArtifactRequest;
import com.duckutils.agent.dto.PageSettings;
import com.duckutils.agent.dto.ReplyArtifacts;
import com.duckutils.agent.dto.RestoreArtifactRequest;
import com.duckutils.agent.dto.SaveArtifactRequest;
import com.duckutils.agent.dto.UpdateArtifactForRunRequest;
import com.duckutils.agent.dto.UpdateArtifactRequest;
import com.duckutils.agent.enums.ArtifactType;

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

    /**
     * The library: the artifacts opened most recently first, then by last change.
     *
     * @param query  a part of the title, any case; null or blank for all
     * @param type   only this type; null for all
     * @param pinned true for only the pinned ones; null or false for all
     */
    List<ArtifactSummaryResponse> list(UUID userId, String query, ArtifactType type, Boolean pinned);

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
     * Renames or pins an artifact. The version, the content and {@code updated_at} stay as they are, so an editor
     * that has it open keeps saving.
     *
     * @throws com.duckutils.common.exceptions.ApiException with 400 when nothing is given, or the title is blank
     */
    ArtifactSummaryResponse update(UUID userId, UUID id, UpdateArtifactRequest request);

    /**
     * Sets how the document is laid out on the page. Like {@link #update}, it leaves the version, the content and
     * {@code updated_at} as they are.
     */
    ArtifactResponse updatePageSettings(UUID userId, UUID id, PageSettings settings);

    /** Deletes the artifact with its versions and its links to conversations and replies. */
    void delete(UUID userId, UUID id);

    /** The conversations that use the artifact, the latest link first. */
    List<ArtifactConversationResponse> conversationsOf(UUID userId, UUID id);

    /**
     * The kept versions of an artifact of the user, the newest first. Not every save keeps one, so numbers have gaps.
     *
     * @throws com.duckutils.common.exceptions.ResourceNotFoundException when the artifact is not the user's
     */
    List<ArtifactVersionResponse> history(UUID userId, UUID id);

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

    /**
     * The artifacts a reply may use: the ones linked to the conversation, with the content of the one the message is
     * about. That one ({@code context.artifactId}) is linked first, as chosen in the panel; the ones picked with @ are
     * linked as mentions, and the ones whose link is pasted in {@code messageText} as links. A first way of linking is
     * kept. Mentioned and pasted ids that are not the user's are ignored.
     *
     * @throws com.duckutils.common.exceptions.ResourceNotFoundException when the open artifact is not the user's
     */
    boolean isOwned(UUID userId, UUID artifactId);

    ReplyArtifacts forReply(UUID userId, UUID conversationId, ArtifactContextRequest context, String messageText);

    /**
     * The artifacts linked to a conversation of the user, newest change first: "In this chat".
     *
     * @throws com.duckutils.common.exceptions.ResourceNotFoundException when the conversation is not the user's
     */
    List<ArtifactSummaryResponse> ofConversation(UUID userId, UUID conversationId);

    /**
     * Writes new text for an artifact on behalf of the assistant, while it writes the reply {@code runId}. The version
     * the user had is kept as a snapshot first, so the change can be undone, and the reply records what it changed.
     *
     * @throws com.duckutils.common.exceptions.ForbiddenException when the run is not a reply being written, or the
     *                                                            artifact is not linked to its conversation
     * @throws com.duckutils.common.exceptions.ApiException       with 409 when {@code basedOnVersion} is not the current
     *                                                            version: the assistant must read the artifact again
     */
    ArtifactResponse updateForRun(UUID runId, UUID artifactId, UpdateArtifactForRunRequest request);

    /**
     * Puts the content of a kept version back, as a new version. Used to undo a change.
     *
     * @throws com.duckutils.common.exceptions.ApiException with 409 when {@code expectedVersion} is not the current version
     */
    ArtifactResponse restore(UUID userId, UUID id, RestoreArtifactRequest request);

    /** The artifacts each of the replies made or changed, by message id. Replies with none are left out. */
    Map<UUID, List<ArtifactRefResponse>> ofMessages(Collection<UUID> messageIds);
}
