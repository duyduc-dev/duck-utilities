package com.duckutils.agent.services.impl;

import com.duckutils.agent.dto.ArtifactConversationResponse;
import com.duckutils.agent.dto.ArtifactContextRequest;
import com.duckutils.agent.dto.ArtifactRefResponse;
import com.duckutils.agent.dto.ArtifactResponse;
import com.duckutils.agent.dto.ArtifactSummaryResponse;
import com.duckutils.agent.dto.ArtifactVersionResponse;
import com.duckutils.agent.dto.CreateArtifactRequest;
import com.duckutils.agent.dto.ReplyArtifact;
import com.duckutils.agent.dto.ReplyArtifacts;
import com.duckutils.agent.dto.RestoreArtifactRequest;
import com.duckutils.agent.dto.SaveArtifactRequest;
import com.duckutils.agent.dto.UpdateArtifactForRunRequest;
import com.duckutils.agent.dto.UpdateArtifactRequest;
import com.duckutils.agent.entities.AgentArtifact;
import com.duckutils.agent.entities.AgentArtifactVersion;
import com.duckutils.agent.entities.AgentConversation;
import com.duckutils.agent.entities.AgentConversationArtifact;
import com.duckutils.agent.entities.AgentConversationMessage;
import com.duckutils.agent.entities.AgentConversationMessageArtifact;
import com.duckutils.agent.entities.ConversationArtifactId;
import com.duckutils.agent.entities.MessageArtifactId;
import com.duckutils.agent.enums.ArtifactAction;
import com.duckutils.agent.enums.ArtifactAuthor;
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
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ForbiddenException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.duckutils.agent.entities.ArtifactVersionId;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ArtifactServiceImplTest {

    @Mock AgentArtifactRepository artifacts;
    @Mock AgentArtifactVersionRepository versions;
    @Mock AgentConversationArtifactRepository links;
    @Mock AgentConversationMessageArtifactRepository messageArtifacts;
    @Mock AgentConversationMessageRepository messages;
    @Mock AgentConversationRepository conversations;

    ArtifactServiceImpl service;

    final UUID userId = UUID.randomUUID();
    final UUID otherUserId = UUID.randomUUID();
    final UUID conversationId = UUID.randomUUID();
    final UUID runId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        when(artifacts.saveAndFlush(any(AgentArtifact.class))).thenAnswer(call -> call.getArgument(0));
        AgentConversation conversation = new AgentConversation();
        conversation.setId(conversationId);
        conversation.setUserId(userId);
        when(conversations.findById(conversationId)).thenReturn(Optional.of(conversation));
        service = new ArtifactServiceImpl(artifacts, versions, links, messageArtifacts, messages, conversations);
    }

    private AgentConversationMessage reply(MessageRole role, MessageStatus status) {
        AgentConversationMessage message = new AgentConversationMessage();
        message.setId(runId);
        message.setAgentConversationId(conversationId);
        message.setRole(role);
        message.setStatus(status);
        return message;
    }

    private AgentArtifact stored(UUID owner) {
        AgentArtifact artifact = new AgentArtifact();
        artifact.setId(UUID.randomUUID());
        artifact.setUserId(owner);
        artifact.setType(ArtifactType.DOC);
        artifact.setTitle("Study notes");
        artifact.setContentText("# Notes");
        return artifact;
    }

    private static CreateArtifactRequest doc(String title, String content) {
        return new CreateArtifactRequest(ArtifactType.DOC, title, content);
    }

    @Test
    void theAssistantMakesADocumentForTheUserOfTheConversationAndLinksItToTheReply() {
        when(messages.findById(runId)).thenReturn(Optional.of(reply(MessageRole.ASSISTANT, MessageStatus.RUNNING)));

        ArtifactResponse made = service.createForRun(runId, doc("  Study notes ", "# Notes"));

        var saved = ArgumentCaptor.forClass(AgentArtifact.class);
        verify(artifacts).saveAndFlush(saved.capture());
        assertThat(saved.getValue().getUserId()).isEqualTo(userId);
        assertThat(saved.getValue().getOriginConversationId()).isEqualTo(conversationId);
        assertThat(made.title()).isEqualTo("Study notes");
        assertThat(made.version()).isEqualTo(1);

        // the first version is kept, written by the assistant through this reply
        var version = ArgumentCaptor.forClass(AgentArtifactVersion.class);
        verify(versions).save(version.capture());
        assertThat(version.getValue().getAuthor()).isEqualTo(ArtifactAuthor.ASSISTANT);
        assertThat(version.getValue().getMessageId()).isEqualTo(runId);

        // the conversation may use it from now on, and the reply records that it made it
        verify(links).link(conversationId, made.id(), "CREATED");
        var made1 = ArgumentCaptor.forClass(AgentConversationMessageArtifact.class);
        verify(messageArtifacts).save(made1.capture());
        assertThat(made1.getValue().getId()).isEqualTo(new MessageArtifactId(runId, made.id()));
        assertThat(made1.getValue().getAction()).isEqualTo(ArtifactAction.CREATED);
        assertThat(made1.getValue().getVersionBefore()).isNull();
        assertThat(made1.getValue().getVersionAfter()).isEqualTo(1);
    }

    @Test
    void aRunThatIsNotWritingAReplyCannotMakeOrReadAnything() {
        UUID artifactId = UUID.randomUUID();
        for (AgentConversationMessage message : List.of(
                reply(MessageRole.ASSISTANT, MessageStatus.COMPLETED),
                reply(MessageRole.ASSISTANT, MessageStatus.FAILED),
                reply(MessageRole.ASSISTANT, MessageStatus.STOPPED),
                reply(MessageRole.USER, MessageStatus.RUNNING))) {
            when(messages.findById(runId)).thenReturn(Optional.of(message));

            assertThatThrownBy(() -> service.createForRun(runId, doc("T", "x"))).isInstanceOf(ForbiddenException.class);
            assertThatThrownBy(() -> service.getForRun(runId, artifactId)).isInstanceOf(ForbiddenException.class);
        }
        when(messages.findById(runId)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.createForRun(runId, doc("T", "x"))).isInstanceOf(ForbiddenException.class);

        verify(artifacts, never()).saveAndFlush(any());
    }

    @Test
    void aRunReadsOnlyTheArtifactsLinkedToItsConversation() {
        AgentArtifact mine = stored(userId);
        when(messages.findById(runId)).thenReturn(Optional.of(reply(MessageRole.ASSISTANT, MessageStatus.RUNNING)));
        when(artifacts.findByIdAndUserId(mine.getId(), userId)).thenReturn(Optional.of(mine));

        // not linked: refused, even though the user owns it
        when(links.existsById(new ConversationArtifactId(conversationId, mine.getId()))).thenReturn(false);
        assertThatThrownBy(() -> service.getForRun(runId, mine.getId())).isInstanceOf(ForbiddenException.class);

        // linked: allowed
        when(links.existsById(new ConversationArtifactId(conversationId, mine.getId()))).thenReturn(true);
        assertThat(service.getForRun(runId, mine.getId()).contentText()).isEqualTo("# Notes");
    }

    @Test
    void aRunNeverReadsAnArtifactOfAnotherUserEvenIfSomeoneLinkedIt() {
        AgentArtifact theirs = stored(otherUserId);
        when(messages.findById(runId)).thenReturn(Optional.of(reply(MessageRole.ASSISTANT, MessageStatus.RUNNING)));
        when(links.existsById(new ConversationArtifactId(conversationId, theirs.getId()))).thenReturn(true);
        when(artifacts.findByIdAndUserId(theirs.getId(), userId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.getForRun(runId, theirs.getId())).isInstanceOf(ForbiddenException.class);
    }

    @Test
    void theUserMakesABlankDocumentAndOnlyTheOwnerCanOpenIt() {
        ArtifactResponse made = service.create(userId, doc("Blank", null));

        assertThat(made.contentText()).isEmpty();
        var version = ArgumentCaptor.forClass(AgentArtifactVersion.class);
        verify(versions).save(version.capture());
        assertThat(version.getValue().getAuthor()).isEqualTo(ArtifactAuthor.USER);
        assertThat(version.getValue().getMessageId()).isNull();
        verify(links, never()).link(any(), any(), any()); // made outside a conversation: linked when first used

        AgentArtifact theirs = stored(otherUserId);
        when(artifacts.findByIdAndUserId(theirs.getId(), userId)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.get(userId, theirs.getId())).isInstanceOf(ResourceNotFoundException.class);
        verify(artifacts, never()).markOpened(any(), any(), any());
    }

    @Test
    void openingAnArtifactMarksItOpened() {
        AgentArtifact mine = stored(userId);
        when(artifacts.findByIdAndUserId(mine.getId(), userId)).thenReturn(Optional.of(mine));

        service.get(userId, mine.getId());

        verify(artifacts).markOpened(eq(mine.getId()), eq(userId), any());
    }

    @Test
    void onlyDocumentsOfAReasonableSizeWithATitleAreAccepted() {
        for (ArtifactType type : List.of(ArtifactType.SHEET, ArtifactType.SLIDES, ArtifactType.DESIGN, ArtifactType.CODE)) {
            assertThatThrownBy(() -> service.create(userId, new CreateArtifactRequest(type, "T", "x")))
                    .isInstanceOf(ApiException.class).hasMessageContaining("only documents");
        }
        assertThatThrownBy(() -> service.create(userId, doc("   ", "x")))
                .isInstanceOf(ApiException.class).hasMessageContaining("title");

        // the limit is in bytes: 3-byte characters count three times
        String justEnough = "a".repeat(ArtifactService.MAX_CONTENT_BYTES);
        String tooMuch = "a".repeat(ArtifactService.MAX_CONTENT_BYTES) + "b";
        String tooManyBytes = "€".repeat(ArtifactService.MAX_CONTENT_BYTES / 3 + 1);
        assertThat(service.create(userId, doc("Edge", justEnough)).contentText()).hasSize(justEnough.length());
        assertThatThrownBy(() -> service.create(userId, doc("Big", tooMuch))).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> service.create(userId, doc("Big", tooManyBytes))).isInstanceOf(ApiException.class);
    }

    @Test
    void aVeryLongTitleIsCutToTheColumn() {
        assertThat(service.create(userId, doc("t".repeat(400), "x")).title()).hasSize(255);
    }

    @Test
    void theRepliesArtifactsAreListedByMessage() {
        UUID messageWith = UUID.randomUUID();
        UUID messageWithout = UUID.randomUUID();
        AgentArtifact artifact = stored(userId);
        AgentConversationMessageArtifact row = new AgentConversationMessageArtifact();
        row.setId(new MessageArtifactId(messageWith, artifact.getId()));
        row.setAction(ArtifactAction.CREATED);
        row.setVersionAfter(1);
        when(messageArtifacts.findByMessageIds(List.of(messageWith, messageWithout))).thenReturn(List.of(row));
        when(artifacts.findByIdIn(List.of(artifact.getId()))).thenReturn(List.of(artifact));

        Map<UUID, List<ArtifactRefResponse>> found = service.ofMessages(List.of(messageWith, messageWithout));

        assertThat(found).containsOnlyKeys(messageWith);
        assertThat(found.get(messageWith)).containsExactly(
                new ArtifactRefResponse(artifact.getId(), ArtifactType.DOC, "Study notes", 1, ArtifactAction.CREATED, null));
        assertThat(service.ofMessages(List.of())).isEmpty();
    }

    private AgentArtifact lockedOf(UUID owner) {
        AgentArtifact mine = stored(owner);
        when(artifacts.lockByIdAndUserId(mine.getId(), owner)).thenReturn(Optional.of(mine));
        return mine;
    }

    private static AgentArtifactVersion snapshot(UUID artifactId, ArtifactAuthor author, Instant at) {
        AgentArtifactVersion last = new AgentArtifactVersion();
        last.setId(new ArtifactVersionId(artifactId, 1));
        last.setAuthor(author);
        last.setCreatedAt(at);
        return last;
    }

    @Test
    void aSaveReplacesBothFormsAndRaisesTheVersion() throws Exception {
        AgentArtifact mine = lockedOf(userId);
        var json = new ObjectMapper().readTree("[{\"type\":\"p\",\"children\":[{\"text\":\"Hi\"}]}]");

        ArtifactResponse saved = service.save(userId, mine.getId(), new SaveArtifactRequest("Hi", json, 1));

        assertThat(saved.version()).isEqualTo(2);
        assertThat(saved.jsonVersion()).isEqualTo(2);
        assertThat(saved.contentJson()).isEqualTo(json);
        assertThat(mine.getContentText()).isEqualTo("Hi");
    }

    @Test
    void aSaveOfAnOlderVersionIsTurnedAwayAndChangesNothing() {
        AgentArtifact mine = lockedOf(userId);
        mine.setVersion(3); // the assistant saved since the editor read version 2

        assertThatThrownBy(() -> service.save(userId, mine.getId(), new SaveArtifactRequest("Mine", null, 2)))
                .isInstanceOf(ApiException.class)
                .satisfies(e -> assertThat(((ApiException) e).getResponseStatus().getHttpStatus().value()).isEqualTo(409));
        assertThat(mine.getContentText()).isEqualTo("# Notes");
        assertThat(mine.getVersion()).isEqualTo(3);
    }

    @Test
    void aSaveOfSomeoneElsesArtifactIsNotFound() {
        AgentArtifact theirs = stored(otherUserId);
        when(artifacts.lockByIdAndUserId(theirs.getId(), userId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.save(userId, theirs.getId(), new SaveArtifactRequest("x", null, 1)))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void aSaveWithoutTheEditorsFormLeavesItStale() {
        AgentArtifact mine = lockedOf(userId);
        mine.setJsonVersion(1);

        service.save(userId, mine.getId(), new SaveArtifactRequest("Plain", null, 1));

        assertThat(mine.getJsonVersion()).isNull();
        assertThat(mine.getContentJson()).isNull();
    }

    @Test
    void autosaveSnapshotsOnlyWhenTheAuthorChangedOrTheLastOneIsOld() {
        AgentArtifact mine = lockedOf(userId);
        UUID id = mine.getId();

        when(versions.findFirstByIdArtifactIdOrderByIdVersionDesc(id))
                .thenReturn(Optional.of(snapshot(id, ArtifactAuthor.USER, Instant.now().minus(1, ChronoUnit.MINUTES))));
        service.save(userId, id, new SaveArtifactRequest("a", null, 1));
        verify(versions, never()).save(any(AgentArtifactVersion.class));

        when(versions.findFirstByIdArtifactIdOrderByIdVersionDesc(id))
                .thenReturn(Optional.of(snapshot(id, ArtifactAuthor.USER, Instant.now().minus(6, ChronoUnit.MINUTES))));
        service.save(userId, id, new SaveArtifactRequest("b", null, 2));
        verify(versions, times(1)).save(any(AgentArtifactVersion.class));

        when(versions.findFirstByIdArtifactIdOrderByIdVersionDesc(id))
                .thenReturn(Optional.of(snapshot(id, ArtifactAuthor.ASSISTANT, Instant.now())));
        service.save(userId, id, new SaveArtifactRequest("c", null, 3));
        verify(versions, times(2)).save(any(AgentArtifactVersion.class));
        verify(versions, times(2)).trim(id, ArtifactService.MAX_SNAPSHOTS);
    }

    @Test
    void aSaveTooLargeInEitherFormIsRefused() throws Exception {
        AgentArtifact mine = lockedOf(userId);
        String hugeText = "x".repeat(ArtifactService.MAX_CONTENT_BYTES + 1);
        var hugeJson = new ObjectMapper().readTree("\"" + "x".repeat(ArtifactService.MAX_JSON_BYTES) + "\"");

        assertThatThrownBy(() -> service.save(userId, mine.getId(), new SaveArtifactRequest(hugeText, null, 1)))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> service.save(userId, mine.getId(), new SaveArtifactRequest("ok", hugeJson, 1)))
                .isInstanceOf(ApiException.class);
    }

    @Test
    void theLibraryIsSearchedByTitleWithTheUsersOwnWildcardsTakenLiterally() {
        service.list(userId, "  50%_Off ", ArtifactType.DOC, true);
        service.list(userId, "  ", null, null);

        verify(artifacts).search(userId, ArtifactType.DOC, true, "%50\\%\\_off%");
        verify(artifacts).search(userId, null, false, null);
    }

    @Test
    void renamingAndPinningChangeOnlyThoseFieldsWithoutTouchingTheVersion() {
        AgentArtifact artifact = stored(userId);
        artifact.setVersion(4);
        when(artifacts.findByIdAndUserId(artifact.getId(), userId)).thenReturn(Optional.of(artifact));
        when(links.countByIdArtifactId(artifact.getId())).thenReturn(3L);

        var summary = service.update(userId, artifact.getId(), new UpdateArtifactRequest("  Plan ", null));
        service.update(userId, artifact.getId(), new UpdateArtifactRequest(null, true));

        verify(artifacts).setTitle(artifact.getId(), userId, "Plan");
        verify(artifacts).setPinned(artifact.getId(), userId, true);
        verify(artifacts, never()).saveAndFlush(any());
        verify(versions, never()).save(any());
        assertThat(summary.version()).isEqualTo(4);
        assertThat(summary.conversationCount()).isEqualTo(3);
    }

    @Test
    void anUpdateWithNothingToChangeOrABlankTitleIsRefused() {
        AgentArtifact artifact = stored(userId);
        when(artifacts.findByIdAndUserId(artifact.getId(), userId)).thenReturn(Optional.of(artifact));

        assertThatThrownBy(() -> service.update(userId, artifact.getId(), new UpdateArtifactRequest(null, null)))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> service.update(userId, artifact.getId(), new UpdateArtifactRequest("   ", true)))
                .isInstanceOf(ApiException.class);

        verify(artifacts, never()).setTitle(any(), any(), any());
        verify(artifacts, never()).setPinned(any(), any(), eq(true));
    }

    @Test
    void anotherUsersArtifactCannotBeRenamedDeletedOrListedForConversations() {
        AgentArtifact artifact = stored(otherUserId);
        when(artifacts.findByIdAndUserId(artifact.getId(), otherUserId)).thenReturn(Optional.of(artifact));

        assertThatThrownBy(() -> service.update(userId, artifact.getId(), new UpdateArtifactRequest("x", null)))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.delete(userId, artifact.getId()))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.conversationsOf(userId, artifact.getId()))
                .isInstanceOf(ResourceNotFoundException.class);

        verify(artifacts, never()).delete(any());
        verify(artifacts, never()).setTitle(any(), any(), any());
    }

    @Test
    void theOwnerDeletesTheArtifactAndSeesTheConversationsThatUsedIt() {
        AgentArtifact artifact = stored(userId);
        when(artifacts.findByIdAndUserId(artifact.getId(), userId)).thenReturn(Optional.of(artifact));
        var used = new ArtifactConversationResponse(conversationId, "Trip plan", Instant.now());
        when(links.findConversations(artifact.getId(), userId)).thenReturn(List.of(used));

        assertThat(service.conversationsOf(userId, artifact.getId())).containsExactly(used);
        service.delete(userId, artifact.getId());

        verify(artifacts).delete(artifact);
    }

    /** A running reply of the conversation, and an artifact of the user that the conversation may use. */
    private AgentArtifact linkedArtifactOfARunningReply() {
        when(messages.findById(runId)).thenReturn(Optional.of(reply(MessageRole.ASSISTANT, MessageStatus.RUNNING)));
        AgentArtifact mine = lockedOf(userId);
        when(links.existsById(new ConversationArtifactId(conversationId, mine.getId()))).thenReturn(true);
        return mine;
    }

    @Test
    void anAssistantEditKeepsTheVersionTheUserHadAndRecordsWhatTheReplyChanged() throws Exception {
        AgentArtifact mine = linkedArtifactOfARunningReply();
        mine.setVersion(4);
        mine.setContentJson(new ObjectMapper().readTree("[{\"type\":\"p\"}]"));
        mine.setJsonVersion(4);

        ArtifactResponse changed = service.updateForRun(runId, mine.getId(), new UpdateArtifactForRunRequest("New text", 4));

        // the user's version 4 was not snapshotted yet, with its editor form; then the assistant's version 5 is, without
        var kept = ArgumentCaptor.forClass(AgentArtifactVersion.class);
        verify(versions, times(2)).save(kept.capture());
        assertThat(kept.getAllValues().get(0).getId().getVersion()).isEqualTo(4);
        assertThat(kept.getAllValues().get(0).getAuthor()).isEqualTo(ArtifactAuthor.USER);
        assertThat(kept.getAllValues().get(0).getContentJson()).isNotNull();
        assertThat(kept.getAllValues().get(1).getId().getVersion()).isEqualTo(5);
        assertThat(kept.getAllValues().get(1).getAuthor()).isEqualTo(ArtifactAuthor.ASSISTANT);
        assertThat(kept.getAllValues().get(1).getMessageId()).isEqualTo(runId);
        assertThat(kept.getAllValues().get(1).getContentJson()).isNull();

        // the text is new, the editor's form is older than it, so the editor will start from the text
        assertThat(changed.version()).isEqualTo(5);
        assertThat(changed.contentText()).isEqualTo("New text");
        assertThat(mine.getJsonVersion()).isEqualTo(4);

        var row = ArgumentCaptor.forClass(AgentConversationMessageArtifact.class);
        verify(messageArtifacts).save(row.capture());
        assertThat(row.getValue().getAction()).isEqualTo(ArtifactAction.UPDATED);
        assertThat(row.getValue().getVersionBefore()).isEqualTo(4);
        assertThat(row.getValue().getVersionAfter()).isEqualTo(5);
        verify(versions).trim(mine.getId(), ArtifactService.MAX_SNAPSHOTS);
    }

    @Test
    void aSecondEditInTheSameReplyKeepsTheVersionItStartedFrom() {
        AgentArtifact mine = linkedArtifactOfARunningReply();
        var earlier = new AgentConversationMessageArtifact();
        earlier.setId(new MessageArtifactId(runId, mine.getId()));
        earlier.setAction(ArtifactAction.CREATED);
        earlier.setVersionAfter(1);
        when(messageArtifacts.findById(earlier.getId())).thenReturn(Optional.of(earlier));
        when(versions.existsById(new ArtifactVersionId(mine.getId(), 1))).thenReturn(true);

        service.updateForRun(runId, mine.getId(), new UpdateArtifactForRunRequest("Second", 1));

        assertThat(earlier.getAction()).isEqualTo(ArtifactAction.CREATED);
        assertThat(earlier.getVersionBefore()).isNull();
        assertThat(earlier.getVersionAfter()).isEqualTo(2);
        verify(versions, times(1)).save(any()); // version 1 was already kept
    }

    @Test
    void anAssistantEditBasedOnAnOlderVersionIsTurnedAwayAndChangesNothing() {
        AgentArtifact mine = linkedArtifactOfARunningReply();
        mine.setVersion(3);

        assertThatThrownBy(() -> service.updateForRun(runId, mine.getId(), new UpdateArtifactForRunRequest("x", 2)))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getMessage()).contains("now version 3"));

        assertThat(mine.getContentText()).isEqualTo("# Notes");
        verify(versions, never()).save(any());
        verify(messageArtifacts, never()).save(any());
    }

    @Test
    void anAssistantEditOutsideTheRunsConversationOrTooLargeIsRefused() {
        AgentArtifact mine = linkedArtifactOfARunningReply();
        AgentArtifact notLinked = lockedOf(userId);

        assertThatThrownBy(() -> service.updateForRun(runId, notLinked.getId(), new UpdateArtifactForRunRequest("x", 1)))
                .isInstanceOf(ForbiddenException.class);
        assertThatThrownBy(() -> service.updateForRun(
                runId, mine.getId(), new UpdateArtifactForRunRequest("x".repeat(ArtifactService.MAX_CONTENT_BYTES + 1), 1)))
                .isInstanceOf(ApiException.class);

        when(messages.findById(runId)).thenReturn(Optional.of(reply(MessageRole.ASSISTANT, MessageStatus.COMPLETED)));
        assertThatThrownBy(() -> service.updateForRun(runId, mine.getId(), new UpdateArtifactForRunRequest("x", 1)))
                .isInstanceOf(ForbiddenException.class);

        verify(artifacts, never()).saveAndFlush(mine);
    }

    @Test
    void restoringPutsAKeptVersionBackAsANewVersionAndKeepsWhatItReplaced() {
        AgentArtifact mine = lockedOf(userId);
        mine.setVersion(5);
        mine.setContentText("Assistant text");
        var kept = new AgentArtifactVersion();
        kept.setId(new ArtifactVersionId(mine.getId(), 4));
        kept.setContentText("Users text");
        when(versions.findById(kept.getId())).thenReturn(Optional.of(kept));

        ArtifactResponse restored = service.restore(userId, mine.getId(), new RestoreArtifactRequest(4, 5));

        assertThat(restored.version()).isEqualTo(6);
        assertThat(restored.contentText()).isEqualTo("Users text");
        assertThat(restored.contentJson()).isNull();
        verify(versions, times(2)).save(any()); // version 5 (what is replaced) and version 6
    }

    @Test
    void aRestoreOfAChangedArtifactOrAMissingVersionOrAnotherUsersArtifactChangesNothing() {
        AgentArtifact mine = lockedOf(userId);
        mine.setVersion(7);

        assertThatThrownBy(() -> service.restore(userId, mine.getId(), new RestoreArtifactRequest(4, 5)))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getMessage()).contains("now version 7"));
        assertThatThrownBy(() -> service.restore(userId, mine.getId(), new RestoreArtifactRequest(4, 7)))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.restore(otherUserId, mine.getId(), new RestoreArtifactRequest(4, 7)))
                .isInstanceOf(ResourceNotFoundException.class);

        verify(artifacts, never()).saveAndFlush(any(AgentArtifact.class));
    }

    @Test
    void aMessageAboutAnArtifactLinksItAndTheReplyGetsTheConversationsArtifactsWithOnlyTheFocusedContent() {
        AgentArtifact focused = stored(userId);
        AgentArtifact other = stored(userId);
        AgentArtifact foreign = stored(otherUserId);
        focused.setUpdatedAt(Instant.parse("2026-12-11T10:00:00Z"));
        other.setUpdatedAt(Instant.parse("2026-12-11T11:00:00Z"));
        foreign.setUpdatedAt(Instant.parse("2026-12-11T12:00:00Z"));
        when(artifacts.findByIdAndUserId(focused.getId(), userId)).thenReturn(Optional.of(focused));
        var linked = List.of(link(focused), link(other), link(foreign));
        when(links.findByIdConversationId(conversationId)).thenReturn(linked);
        when(artifacts.findByIdIn(List.of(focused.getId(), other.getId(), foreign.getId())))
                .thenReturn(List.of(focused, other, foreign));

        var found = service.forReply(userId, conversationId, new ArtifactContextRequest(focused.getId(), "  "), "hi");

        verify(links).link(conversationId, focused.getId(), "PICKER");
        assertThat(found.focusedId()).isEqualTo(focused.getId());
        assertThat(found.selection()).isNull();
        // the newest change first, and nothing of another user's
        assertThat(found.items()).extracting(ReplyArtifact::id).containsExactly(other.getId(), focused.getId());
        assertThat(found.items().get(0).contentText()).isNull();
        assertThat(found.items().get(1).contentText()).isEqualTo("# Notes");
    }

    @Test
    void aMessageAboutSomeoneElsesArtifactIsRefusedAndLinksNothing() {
        AgentArtifact foreign = stored(otherUserId);
        when(artifacts.findByIdAndUserId(foreign.getId(), userId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.forReply(userId, conversationId, new ArtifactContextRequest(foreign.getId(), null), "hi"))
                .isInstanceOf(ResourceNotFoundException.class);

        verify(links, never()).link(any(), any(), any());
    }

    @Test
    void aConversationWithoutArtifactsGetsNone() {
        assertThat(service.forReply(userId, conversationId, null, "hi")).isEqualTo(ReplyArtifacts.NONE);
    }

    @Test
    void aPastedLinkAndAMentionLinkTheUsersArtifactsAndIgnoreEveryoneElses() {
        AgentArtifact pasted = stored(userId);
        AgentArtifact mentioned = stored(userId);
        AgentArtifact foreign = stored(otherUserId);
        UUID unknown = UUID.randomUUID();
        when(artifacts.findByIdIn(List.of(mentioned.getId(), pasted.getId(), foreign.getId(), unknown)))
                .thenReturn(List.of(pasted, mentioned, foreign));
        String text = "update https://duck.example/artifacts/" + pasted.getId().toString().toUpperCase()
                + " and https://duck.example/chat?id=x&artifact=" + foreign.getId()
                + " and /artifacts/" + pasted.getId() + " and /artifacts/" + unknown + " and /artifacts/not-an-id";

        service.forReply(userId, conversationId,
                new ArtifactContextRequest(null, null, List.of(mentioned.getId())), text);

        verify(links).link(conversationId, mentioned.getId(), "MENTION");
        verify(links).link(conversationId, pasted.getId(), "LINK");
        verify(links, never()).link(any(), eq(foreign.getId()), any());
        verify(links, never()).link(any(), eq(unknown), any());
        verify(links, never()).link(any(), any(), eq("PICKER"));
    }

    @Test
    void theChatsArtifactsAreListedOnlyForTheOwnerOfTheChat() {
        var found = new ArtifactSummaryResponse(
                UUID.randomUUID(), ArtifactType.DOC, "Notes", 2, false, Instant.now(), null, "# Notes", 1);
        when(conversations.findByIdAndUserId(conversationId, userId))
                .thenReturn(Optional.of(new AgentConversation()));
        when(artifacts.findOfConversation(userId, conversationId)).thenReturn(List.of(found));

        assertThat(service.ofConversation(userId, conversationId)).containsExactly(found);
        assertThatThrownBy(() -> service.ofConversation(otherUserId, conversationId))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void theHistoryOfAnArtifactIsOnlyForItsOwner() {
        AgentArtifact artifact = stored(userId);
        when(artifacts.findByIdAndUserId(artifact.getId(), userId)).thenReturn(Optional.of(artifact));
        var kept = new ArtifactVersionResponse(3, ArtifactAuthor.ASSISTANT, Instant.now(), conversationId, "Trip plan");
        when(versions.history(artifact.getId())).thenReturn(List.of(kept));

        assertThat(service.history(userId, artifact.getId())).containsExactly(kept);
        assertThatThrownBy(() -> service.history(otherUserId, artifact.getId()))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    private AgentConversationArtifact link(AgentArtifact artifact) {
        var link = new AgentConversationArtifact();
        link.setId(new ConversationArtifactId(conversationId, artifact.getId()));
        return link;
    }

    @Test
    void pageSettingsAreSetOnTheOwnersArtifactWithoutANewVersion() {
        AgentArtifact artifact = stored(userId);
        var settings = settings();
        artifact.setPageSettings(settings);
        when(artifacts.setPageSettings(artifact.getId(), userId, settings)).thenReturn(1);
        when(artifacts.findByIdAndUserId(artifact.getId(), userId)).thenReturn(Optional.of(artifact));

        var response = service.updatePageSettings(userId, artifact.getId(), settings);

        assertThat(response.pageSettings()).isEqualTo(settings);
        assertThat(response.version()).isEqualTo(1);
        verify(artifacts, never()).saveAndFlush(any());
        org.mockito.Mockito.verifyNoInteractions(versions);
    }

    @Test
    void pageSettingsOfAnotherUsersArtifactAreNotFound() {
        assertThatThrownBy(() -> service.updatePageSettings(userId, UUID.randomUUID(), settings()))
                .isInstanceOf(com.duckutils.common.exceptions.ResourceNotFoundException.class);
    }

    private static com.duckutils.agent.dto.PageSettings settings() {
        var margin = java.math.BigDecimal.valueOf(20);
        return new com.duckutils.agent.dto.PageSettings(
                "arial", java.math.BigDecimal.valueOf(12), margin, margin, margin, margin, "auto", true, false);
    }
}
