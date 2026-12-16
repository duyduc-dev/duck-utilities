package com.duckutils.agent.services.impl;

import com.duckutils.agent.dto.ArtifactContextRequest;
import com.duckutils.agent.dto.ArtifactConversationResponse;
import com.duckutils.agent.dto.ArtifactRefResponse;
import com.duckutils.agent.dto.ArtifactResponse;
import com.duckutils.agent.dto.ArtifactSummaryResponse;
import com.duckutils.agent.dto.ArtifactVersionResponse;
import com.duckutils.agent.dto.CreateArtifactRequest;
import com.duckutils.agent.dto.PageSettings;
import com.duckutils.agent.dto.ReplyArtifact;
import com.duckutils.agent.dto.ReplyArtifacts;
import com.duckutils.agent.dto.RestoreArtifactRequest;
import com.duckutils.agent.dto.SaveArtifactRequest;
import com.duckutils.agent.dto.UpdateArtifactForRunRequest;
import com.duckutils.agent.dto.UpdateArtifactRequest;
import com.duckutils.agent.entities.AgentArtifact;
import com.duckutils.agent.entities.AgentArtifactVersion;
import com.duckutils.agent.entities.AgentConversation;
import com.duckutils.agent.entities.AgentConversationMessage;
import com.duckutils.agent.entities.AgentConversationMessageArtifact;
import com.duckutils.agent.entities.ArtifactVersionId;
import com.duckutils.agent.entities.ConversationArtifactId;
import com.duckutils.agent.entities.MessageArtifactId;
import com.duckutils.agent.enums.ArtifactAction;
import com.duckutils.agent.enums.ArtifactAuthor;
import com.duckutils.agent.enums.ArtifactLinkSource;
import com.duckutils.agent.enums.ArtifactType;
import com.duckutils.agent.enums.MessageRole;
import com.duckutils.agent.enums.MessageStatus;
import com.duckutils.agent.repositories.AgentArtifactRepository;
import com.duckutils.agent.repositories.AgentArtifactVersionRepository;
import com.duckutils.agent.repositories.AgentConversationArtifactRepository;
import com.duckutils.agent.repositories.AgentConversationMessageArtifactRepository;
import com.duckutils.agent.repositories.AgentConversationMessageRepository;
import com.duckutils.agent.repositories.AgentConversationRepository;
import com.duckutils.agent.services.ArtifactService;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ForbiddenException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Collection;
import java.util.Comparator;
import java.util.ArrayList;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ArtifactServiceImpl implements ArtifactService {

    /** Autosave runs about once a second; a snapshot per save would fill the history in minutes. */
    private static final Duration SNAPSHOT_INTERVAL = Duration.ofMinutes(5);

    /** The share link of an artifact ("/artifacts/{id}"), or the "artifact={id}" of a copied chat address. */
    private static final Pattern ARTIFACT_LINK = Pattern.compile(
            "(?:/artifacts/|[?&]artifact=)([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})");

    private final AgentArtifactRepository artifacts;
    private final AgentArtifactVersionRepository versions;
    private final AgentConversationArtifactRepository links;
    private final AgentConversationMessageArtifactRepository messageArtifacts;
    private final AgentConversationMessageRepository messages;
    private final AgentConversationRepository conversations;

    @Override
    @Transactional
    public ArtifactResponse create(UUID userId, CreateArtifactRequest request) {
        AgentArtifact artifact = newArtifact(userId, null, request);
        saveSnapshot(artifact, ArtifactAuthor.USER, null);
        return ArtifactResponse.from(artifact);
    }

    @Override
    @Transactional(readOnly = true)
    public List<ArtifactSummaryResponse> list(UUID userId, String query, ArtifactType type, Boolean pinned) {
        boolean hasQuery = query != null && !query.isBlank();
        String pattern = hasQuery ? ConversationServiceImpl.likePattern(query.strip()) : null;
        return artifacts.search(userId, type, Boolean.TRUE.equals(pinned), pattern);
    }

    @Override
    @Transactional
    public ArtifactResponse get(UUID userId, UUID id) {
        AgentArtifact artifact = artifacts.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Artifact not found"));
        artifacts.markOpened(id, userId, Instant.now());
        return ArtifactResponse.from(artifact);
    }

    @Override
    @Transactional
    public ArtifactResponse save(UUID userId, UUID id, SaveArtifactRequest request) {
        if (request.contentText().getBytes(StandardCharsets.UTF_8).length > MAX_CONTENT_BYTES) {
            throw new ApiException(ResponseStatus.BAD_REQUEST,
                    "contentText: larger than " + (MAX_CONTENT_BYTES / 1024) + " KB");
        }
        if (request.contentJson() != null
                && request.contentJson().toString().getBytes(StandardCharsets.UTF_8).length > MAX_JSON_BYTES) {
            throw new ApiException(ResponseStatus.BAD_REQUEST,
                    "contentJson: larger than " + (MAX_JSON_BYTES / 1024) + " KB");
        }

        AgentArtifact artifact = artifacts.lockByIdAndUserId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Artifact not found"));
        if (artifact.getVersion() != request.expectedVersion()) {
            throw new ApiException(ResponseStatus.CONFLICT,
                    "The document changed since you opened it (now version " + artifact.getVersion() + ")");
        }

        artifact.setContentText(request.contentText());
        artifact.setContentJson(request.contentJson());
        artifact.setVersion(artifact.getVersion() + 1);
        artifact.setJsonVersion(request.contentJson() == null ? null : artifact.getVersion());
        artifacts.saveAndFlush(artifact);

        if (dueForSnapshot(artifact.getId())) {
            saveSnapshot(artifact, ArtifactAuthor.USER, null);
            versions.trim(artifact.getId(), MAX_SNAPSHOTS);
        }
        return ArtifactResponse.from(artifact);
    }

    @Override
    @Transactional
    public ArtifactSummaryResponse update(UUID userId, UUID id, UpdateArtifactRequest request) {
        artifacts.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Artifact not found"));

        String title = request.title() == null ? null : request.title().strip();
        if (request.title() != null && title.isEmpty()) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, "title: must not be blank");
        }
        if (title == null && request.pinned() == null) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, "Nothing to change: give a title or pinned");
        }

        if (title != null) {
            artifacts.setTitle(id, userId, title);
        }
        if (request.pinned() != null) {
            artifacts.setPinned(id, userId, request.pinned());
        }

        // the updates above bypass the entity, so it is read again
        AgentArtifact changed = artifacts.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Artifact not found"));
        return ArtifactSummaryResponse.from(changed, links.countByIdArtifactId(id));
    }

    @Override
    @Transactional
    public ArtifactResponse updatePageSettings(UUID userId, UUID id, PageSettings settings) {
        if (artifacts.setPageSettings(id, userId, settings) == 0) {
            throw new ResourceNotFoundException("Artifact not found");
        }
        return ArtifactResponse.from(artifacts.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Artifact not found")));
    }

    @Override
    @Transactional
    public void delete(UUID userId, UUID id) {
        // the versions and the links go with it (ON DELETE CASCADE)
        artifacts.delete(artifacts.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Artifact not found")));
    }

    @Override
    @Transactional(readOnly = true)
    public List<ArtifactConversationResponse> conversationsOf(UUID userId, UUID id) {
        artifacts.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Artifact not found"));
        return links.findConversations(id, userId);
    }

    @Override
    @Transactional
    public ArtifactResponse createForRun(UUID runId, CreateArtifactRequest request) {
        AgentConversationMessage reply = runningReply(runId);
        AgentConversation conversation = conversations.findById(reply.getAgentConversationId())
                .orElseThrow(() -> new ForbiddenException("The conversation of this run is gone"));

        AgentArtifact artifact = newArtifact(conversation.getUserId(), conversation.getId(), request);
        saveSnapshot(artifact, ArtifactAuthor.ASSISTANT, runId);

        links.link(conversation.getId(), artifact.getId(), ArtifactLinkSource.CREATED.name());

        AgentConversationMessageArtifact made = new AgentConversationMessageArtifact();
        made.setId(new MessageArtifactId(runId, artifact.getId()));
        made.setAction(ArtifactAction.CREATED);
        made.setVersionAfter(artifact.getVersion());
        messageArtifacts.save(made);

        return ArtifactResponse.textOnly(artifact);
    }

    @Override
    @Transactional(readOnly = true)
    public boolean isOwned(UUID userId, UUID artifactId) {
        return artifacts.findByIdAndUserId(artifactId, userId).isPresent();
    }

    @Override
    @Transactional
    public ReplyArtifacts forReply(
            UUID userId, UUID conversationId, ArtifactContextRequest context, String messageText) {
        UUID focusedId = null;
        String selection = null;

        // the open artifact: the user must own it, or the message is refused
        if (context != null && context.artifactId() != null) {
            artifacts.findByIdAndUserId(context.artifactId(), userId)
                    .orElseThrow(() -> new ResourceNotFoundException("Artifact not found"));
            links.link(conversationId, context.artifactId(), ArtifactLinkSource.PICKER.name());
            focusedId = context.artifactId();
            selection = context.selection() == null || context.selection().isBlank() ? null : context.selection();
        }

        // artifacts named in the message: picked with @, or a pasted link. Ids that are not the user's are ignored,
        // so a link to someone else's artifact does nothing and says nothing.
        List<UUID> mentioned = context == null || context.mentionedIds() == null ? List.of() : context.mentionedIds();
        List<UUID> pasted = new ArrayList<>();
        Matcher found = ARTIFACT_LINK.matcher(messageText == null ? "" : messageText);
        while (found.find()) {
            try {
                pasted.add(UUID.fromString(found.group(1)));
            } catch (IllegalArgumentException e) {
                // not an id after all
            }
        }
        List<UUID> named = Stream.concat(mentioned.stream(), pasted.stream()).distinct().toList();
        if (!named.isEmpty()) {
            Set<UUID> owned = artifacts.findByIdIn(named).stream()
                    .filter(artifact -> artifact.getUserId().equals(userId))
                    .map(AgentArtifact::getId)
                    .collect(Collectors.toSet());
            mentioned.stream().filter(owned::contains)
                    .forEach(id -> links.link(conversationId, id, ArtifactLinkSource.MENTION.name()));
            pasted.stream().distinct().filter(owned::contains)
                    .forEach(id -> links.link(conversationId, id, ArtifactLinkSource.LINK.name()));
        }

        List<UUID> linkedIds = links.findByIdConversationId(conversationId).stream()
                .map(link -> link.getId().getArtifactId())
                .toList();
        if (linkedIds.isEmpty()) {
            return ReplyArtifacts.NONE;
        }

        // only the artifacts of this user: a link to anyone else's is never followed
        UUID focused = focusedId;
        List<ReplyArtifact> items = artifacts.findByIdIn(linkedIds).stream()
                .filter(artifact -> artifact.getUserId().equals(userId))
                .sorted(Comparator.comparing(AgentArtifact::getUpdatedAt).reversed())
                .map(artifact -> new ReplyArtifact(
                        artifact.getId(),
                        artifact.getTitle(),
                        artifact.getVersion(),
                        artifact.getUpdatedAt(),
                        artifact.getId().equals(focused) ? artifact.getContentText() : null))
                .toList();
        return new ReplyArtifacts(items, focusedId, selection);
    }

    @Override
    @Transactional(readOnly = true)
    public List<ArtifactVersionResponse> history(UUID userId, UUID id) {
        artifacts.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Artifact not found"));
        return versions.history(id);
    }

    @Override
    @Transactional(readOnly = true)
    public List<ArtifactSummaryResponse> ofConversation(UUID userId, UUID conversationId) {
        conversations.findByIdAndUserId(conversationId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversation not found"));
        return artifacts.findOfConversation(userId, conversationId);
    }

    @Override
    @Transactional
    public ArtifactResponse updateForRun(UUID runId, UUID artifactId, UpdateArtifactForRunRequest request) {
        if (request.contentText().getBytes(StandardCharsets.UTF_8).length > MAX_CONTENT_BYTES) {
            throw new ApiException(ResponseStatus.BAD_REQUEST,
                    "contentText: larger than " + (MAX_CONTENT_BYTES / 1024) + " KB");
        }

        AgentConversationMessage reply = runningReply(runId);
        UUID conversationId = reply.getAgentConversationId();
        if (!links.existsById(new ConversationArtifactId(conversationId, artifactId))) {
            throw new ForbiddenException("This artifact is not in this conversation");
        }
        UUID userId = conversations.findById(conversationId)
                .orElseThrow(() -> new ForbiddenException("The conversation of this run is gone"))
                .getUserId();
        AgentArtifact artifact = artifacts.lockByIdAndUserId(artifactId, userId)
                .orElseThrow(() -> new ForbiddenException("This artifact is not in this conversation"));
        if (artifact.getVersion() != request.basedOnVersion()) {
            throw new ApiException(ResponseStatus.CONFLICT,
                    "The document changed since you read it (now version " + artifact.getVersion()
                            + "): read it again before editing");
        }

        // the user's save is only snapshotted now and then, so the version being replaced may not be kept yet
        int versionBefore = artifact.getVersion();
        if (!versions.existsById(new ArtifactVersionId(artifactId, versionBefore))) {
            saveSnapshot(artifact, ArtifactAuthor.USER, null);
        }

        // the editor's form is left as it was: it is older than the text now, and the editor starts from the text
        artifact.setContentText(request.contentText());
        artifact.setVersion(versionBefore + 1);
        artifacts.saveAndFlush(artifact);
        saveSnapshot(artifact, ArtifactAuthor.ASSISTANT, runId);
        versions.trim(artifactId, MAX_SNAPSHOTS);

        // a reply that changes the same artifact twice is one change: it keeps the version it started from
        AgentConversationMessageArtifact made = messageArtifacts.findById(new MessageArtifactId(runId, artifactId))
                .orElseGet(() -> {
                    AgentConversationMessageArtifact row = new AgentConversationMessageArtifact();
                    row.setId(new MessageArtifactId(runId, artifactId));
                    row.setAction(ArtifactAction.UPDATED);
                    row.setVersionBefore(versionBefore);
                    return row;
                });
        made.setVersionAfter(artifact.getVersion());
        messageArtifacts.save(made);

        return ArtifactResponse.textOnly(artifact);
    }

    @Override
    @Transactional
    public ArtifactResponse restore(UUID userId, UUID id, RestoreArtifactRequest request) {
        AgentArtifact artifact = artifacts.lockByIdAndUserId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Artifact not found"));
        if (artifact.getVersion() != request.expectedVersion()) {
            throw new ApiException(ResponseStatus.CONFLICT,
                    "The document changed since you opened it (now version " + artifact.getVersion() + ")");
        }
        AgentArtifactVersion kept = versions.findById(new ArtifactVersionId(id, request.version()))
                .orElseThrow(() -> new ResourceNotFoundException("That version is no longer kept"));

        // what is replaced stays available too
        if (!versions.existsById(new ArtifactVersionId(id, artifact.getVersion()))) {
            saveSnapshot(artifact, ArtifactAuthor.USER, null);
        }

        JsonNode keptJson = kept.getContentJson() == null || kept.getContentJson().isNull()
                ? null : kept.getContentJson();
        artifact.setContentText(kept.getContentText());
        artifact.setContentJson(keptJson);
        artifact.setVersion(artifact.getVersion() + 1);
        artifact.setJsonVersion(keptJson == null ? null : artifact.getVersion());
        artifacts.saveAndFlush(artifact);
        saveSnapshot(artifact, ArtifactAuthor.USER, null);
        versions.trim(id, MAX_SNAPSHOTS);
        return ArtifactResponse.from(artifact);
    }

    @Override
    @Transactional(readOnly = true)
    public ArtifactResponse getForRun(UUID runId, UUID artifactId) {
        AgentConversationMessage reply = runningReply(runId);
        UUID conversationId = reply.getAgentConversationId();

        // the list of the conversation is the only way in: an id the conversation was never given is refused
        if (!links.existsById(new ConversationArtifactId(conversationId, artifactId))) {
            throw new ForbiddenException("This artifact is not in this conversation");
        }
        UUID userId = conversations.findById(conversationId)
                .orElseThrow(() -> new ForbiddenException("The conversation of this run is gone"))
                .getUserId();
        AgentArtifact artifact = artifacts.findByIdAndUserId(artifactId, userId)
                .orElseThrow(() -> new ForbiddenException("This artifact is not in this conversation"));
        return ArtifactResponse.textOnly(artifact);
    }

    @Override
    @Transactional(readOnly = true)
    public Map<UUID, List<ArtifactRefResponse>> ofMessages(Collection<UUID> messageIds) {
        if (messageIds.isEmpty()) {
            return Map.of();
        }
        List<AgentConversationMessageArtifact> rows = messageArtifacts.findByMessageIds(messageIds);
        if (rows.isEmpty()) {
            return Map.of();
        }
        Map<UUID, AgentArtifact> byId = new LinkedHashMap<>();
        artifacts.findByIdIn(rows.stream().map(row -> row.getId().getArtifactId()).distinct().toList())
                .forEach(artifact -> byId.put(artifact.getId(), artifact));

        Map<UUID, List<ArtifactRefResponse>> byMessage = new LinkedHashMap<>();
        for (AgentConversationMessageArtifact row : rows) {
            AgentArtifact artifact = byId.get(row.getId().getArtifactId());
            if (artifact == null) {
                continue;
            }
            byMessage.computeIfAbsent(row.getId().getMessageId(), key -> new java.util.ArrayList<>())
                    .add(new ArtifactRefResponse(
                            artifact.getId(), artifact.getType(), artifact.getTitle(),
                            row.getVersionAfter(), row.getAction(), row.getVersionBefore()));
        }
        return byMessage;
    }

    /** The reply being written, or a refusal: the agent's calls only work while that reply runs. */
    private AgentConversationMessage runningReply(UUID runId) {
        AgentConversationMessage reply = messages.findById(runId)
                .orElseThrow(() -> new ForbiddenException("Unknown run"));
        if (reply.getRole() != MessageRole.ASSISTANT || reply.getStatus() != MessageStatus.RUNNING) {
            throw new ForbiddenException("This run is not writing a reply");
        }
        return reply;
    }

    private AgentArtifact newArtifact(UUID userId, UUID originConversationId, CreateArtifactRequest request) {
        if (request.type() != ArtifactType.DOC) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, "type: only documents can be made for now");
        }
        String title = request.title() == null ? "" : request.title().strip();
        if (title.isEmpty()) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, "title: is required");
        }
        String content = request.contentText() == null ? "" : request.contentText();
        if (content.getBytes(StandardCharsets.UTF_8).length > MAX_CONTENT_BYTES) {
            throw new ApiException(ResponseStatus.BAD_REQUEST,
                    "contentText: larger than " + (MAX_CONTENT_BYTES / 1024) + " KB");
        }

        AgentArtifact artifact = new AgentArtifact();
        artifact.setId(UUID.randomUUID());
        artifact.setUserId(userId);
        artifact.setType(request.type());
        artifact.setTitle(title.length() > 255 ? title.substring(0, 255) : title);
        artifact.setContentText(content);
        artifact.setOriginConversationId(originConversationId);
        return artifacts.saveAndFlush(artifact);
    }

    /** A user save is worth a snapshot when the last one was not the user's, or is old. */
    private boolean dueForSnapshot(UUID artifactId) {
        return versions.findFirstByIdArtifactIdOrderByIdVersionDesc(artifactId)
                .map(last -> last.getAuthor() != ArtifactAuthor.USER
                        || last.getCreatedAt().isBefore(Instant.now().minus(SNAPSHOT_INTERVAL)))
                .orElse(true);
    }

    private void saveSnapshot(AgentArtifact artifact, ArtifactAuthor author, UUID messageId) {
        // the editor's form is only kept when it is the form of this version: otherwise it is out of date
        boolean jsonIsCurrent = artifact.getContentJson() != null
                && artifact.getJsonVersion() != null
                && artifact.getJsonVersion() == artifact.getVersion();

        AgentArtifactVersion snapshot = new AgentArtifactVersion();
        snapshot.setId(new ArtifactVersionId(artifact.getId(), artifact.getVersion()));
        snapshot.setContentText(artifact.getContentText());
        snapshot.setContentJson(jsonIsCurrent ? artifact.getContentJson() : null);
        snapshot.setAuthor(author);
        snapshot.setMessageId(messageId);
        versions.save(snapshot);
    }
}
