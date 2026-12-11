package com.duckutils.agent.services.impl;

import com.duckutils.agent.dto.ArtifactRefResponse;
import com.duckutils.agent.dto.ArtifactResponse;
import com.duckutils.agent.dto.ArtifactSummaryResponse;
import com.duckutils.agent.dto.CreateArtifactRequest;
import com.duckutils.agent.dto.SaveArtifactRequest;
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
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ArtifactServiceImpl implements ArtifactService {

    /** Autosave runs about once a second; a snapshot per save would fill the history in minutes. */
    private static final Duration SNAPSHOT_INTERVAL = Duration.ofMinutes(5);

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
    public List<ArtifactSummaryResponse> list(UUID userId) {
        return artifacts.findByUserIdOrderByUpdatedAtDesc(userId).stream()
                .map(ArtifactSummaryResponse::from)
                .toList();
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
                            row.getVersionAfter(), row.getAction()));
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
        AgentArtifactVersion snapshot = new AgentArtifactVersion();
        snapshot.setId(new ArtifactVersionId(artifact.getId(), artifact.getVersion()));
        snapshot.setContentText(artifact.getContentText());
        snapshot.setContentJson(artifact.getContentJson());
        snapshot.setAuthor(author);
        snapshot.setMessageId(messageId);
        versions.save(snapshot);
    }
}
