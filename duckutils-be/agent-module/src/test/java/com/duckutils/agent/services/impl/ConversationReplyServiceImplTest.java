package com.duckutils.agent.services.impl;

import com.duckutils.agent.client.ConversationAgent;
import com.duckutils.agent.config.ConversationProperties;
import com.duckutils.agent.dto.AgentReplyRequest;
import com.duckutils.agent.dto.PreparedReply;
import com.duckutils.agent.dto.ReplyEventSink;
import com.duckutils.agent.entities.AgentConversation;
import com.duckutils.agent.entities.AgentConversationMessage;
import com.duckutils.agent.enums.MessageRole;
import com.duckutils.agent.enums.MessageStatus;
import com.duckutils.agent.exception.AgentCallException;
import com.duckutils.agent.repositories.AgentConversationMessageRepository;
import com.duckutils.agent.repositories.AgentConversationRepository;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.core.task.SyncTaskExecutor;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ConversationReplyServiceImplTest {

    @Mock AgentConversationRepository conversations;
    @Mock AgentConversationMessageRepository messages;
    @Mock ConversationAgent agent;
    @Mock TransactionTemplate transaction;
    @Mock com.duckutils.agent.services.ConversationAttachmentService attachments;
    @Mock com.duckutils.agent.services.ArtifactService artifacts;
    @Mock com.duckutils.agent.services.UsageLimitService usageLimits;
    @Mock com.duckutils.agent.services.MemoryService memories;
    @Mock com.duckutils.agent.services.ConversationEventService events;

    ConversationProperties properties = new ConversationProperties();
    ConversationReplyServiceImpl service;

    final UUID userId = UUID.randomUUID();
    final UUID conversationId = UUID.randomUUID();

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        when(transaction.execute(any())).thenAnswer(call ->
                ((TransactionCallback<Object>) call.getArgument(0)).doInTransaction(mock(TransactionStatus.class)));
        org.mockito.Mockito.doAnswer(call -> {
            ((java.util.function.Consumer<TransactionStatus>) call.getArgument(0)).accept(mock(TransactionStatus.class));
            return null;
        }).when(transaction).executeWithoutResult(any());
        when(messages.saveAndFlush(any(AgentConversationMessage.class))).thenAnswer(call -> {
            AgentConversationMessage saved = call.getArgument(0);
            saved.setCreatedAt(Instant.now());
            return saved;
        });
        service = new ConversationReplyServiceImpl(
                conversations, messages, agent, transaction, new SyncTaskExecutor(), properties, attachments,
                artifacts, usageLimits, memories, events);
    }

    private static <T> T mock(Class<T> type) {
        return org.mockito.Mockito.mock(type);
    }

    private AgentConversation conversation() {
        AgentConversation conversation = new AgentConversation();
        conversation.setId(conversationId);
        conversation.setUserId(userId);
        return conversation;
    }

    private AgentConversationMessage message(MessageRole role, MessageStatus status, String content) {
        AgentConversationMessage message = new AgentConversationMessage();
        message.setId(UUID.randomUUID());
        message.setAgentConversationId(conversationId);
        message.setRole(role);
        message.setStatus(status);
        message.setContent(content);
        message.setCreatedAt(Instant.now());
        return message;
    }

    /** Records the events of a reply. */
    static class RecordingSink implements ReplyEventSink {
        final List<String> events = new ArrayList<>();
        final List<Object> data = new ArrayList<>();
        boolean completed;
        boolean broken;

        @Override
        public void send(String event, Object payload) throws IOException {
            if (broken) {
                throw new IOException("client gone");
            }
            events.add(event);
            data.add(payload);
        }

        @Override
        public void complete() {
            completed = true;
        }
    }

    private void ownConversationWith(List<AgentConversationMessage> earlier) {
        when(conversations.findByIdAndUserId(conversationId, userId)).thenReturn(Optional.of(conversation()));
        when(messages.findByAgentConversationIdOrderBySeqAsc(conversationId)).thenReturn(earlier);
    }

    private void finishReturnsTheRow() {
        when(messages.finish(any(), anyString(), any(), any(), any(), any(), any())).thenReturn(1);
        when(messages.findById(any())).thenAnswer(call -> {
            AgentConversationMessage reply = message(MessageRole.ASSISTANT, MessageStatus.COMPLETED, "done");
            reply.setId(call.getArgument(0));
            return Optional.of(reply);
        });
    }

    // prepare

    @Test
    void prepareSavesTheUserMessageThenARunningReplyAndBuildsTheRequest() {
        ownConversationWith(List.of(
                message(MessageRole.USER, MessageStatus.COMPLETED, "q1"),
                message(MessageRole.ASSISTANT, MessageStatus.COMPLETED, "a1")));

        PreparedReply reply = service.prepare(userId, conversationId, "q2", " gpt ");

        var saved = org.mockito.ArgumentCaptor.forClass(AgentConversationMessage.class);
        verify(messages, org.mockito.Mockito.times(2)).saveAndFlush(saved.capture());
        assertThat(saved.getAllValues().get(0).getRole()).isEqualTo(MessageRole.USER);
        assertThat(saved.getAllValues().get(0).getStatus()).isEqualTo(MessageStatus.COMPLETED);
        assertThat(saved.getAllValues().get(1).getRole()).isEqualTo(MessageRole.ASSISTANT);
        assertThat(saved.getAllValues().get(1).getStatus()).isEqualTo(MessageStatus.RUNNING);
        assertThat(saved.getAllValues().get(1).getModelId()).isEqualTo("gpt");

        AgentReplyRequest request = reply.request();
        assertThat(request.runId()).isEqualTo(reply.assistantMessageId());
        assertThat(request.modelId()).isEqualTo("gpt");
        assertThat(request.messages()).extracting("content").containsExactly("q1", "a1", "q2");
        assertThat(reply.firstMessage()).isFalse();
        assertThat(reply.userMessage().content()).isEqualTo("q2");
        verify(conversations).touch(eq(conversationId), any());
    }

    // artifacts

    @Test
    void sendingAMessageAboutAnArtifactStoresTheContextAndGivesTheReplyTheConversationsArtifacts() {
        ownConversationWith(List.of());
        UUID artifactId = UUID.randomUUID();
        var focus = new com.duckutils.agent.dto.ArtifactContextRequest(artifactId, "section two");
        var found = new com.duckutils.agent.dto.ReplyArtifacts(
                List.of(new com.duckutils.agent.dto.ReplyArtifact(artifactId, "Notes", 3, Instant.now(), "# Notes")),
                artifactId,
                "section two");
        when(artifacts.forReply(userId, conversationId, focus, "shorten it")).thenReturn(found);

        PreparedReply reply = service.prepare(userId, conversationId, "shorten it", null, List.of(), focus);

        var saved = org.mockito.ArgumentCaptor.forClass(AgentConversationMessage.class);
        verify(messages, org.mockito.Mockito.times(2)).saveAndFlush(saved.capture());
        assertThat(saved.getAllValues().get(0).getArtifactContext().get("artifactId").asText())
                .isEqualTo(artifactId.toString());
        assertThat(saved.getAllValues().get(0).getArtifactContext().get("selection").asText()).isEqualTo("section two");
        assertThat(saved.getAllValues().get(1).getArtifactContext()).isNull();
        assertThat(reply.request().artifacts()).isSameAs(found);
    }

    @Test
    void aMessageWithoutAnArtifactStoresNoContextButStillAsksForTheConversationsArtifacts() {
        ownConversationWith(List.of());

        service.prepare(userId, conversationId, "hello", null);

        var saved = org.mockito.ArgumentCaptor.forClass(AgentConversationMessage.class);
        verify(messages, org.mockito.Mockito.times(2)).saveAndFlush(saved.capture());
        assertThat(saved.getAllValues().get(0).getArtifactContext()).isNull();
        verify(artifacts).forReply(userId, conversationId, null, "hello");
    }

    // attachments

    private static com.duckutils.agent.dto.AttachmentView view(UUID id, String name) {
        return new com.duckutils.agent.dto.AttachmentView(
                new com.duckutils.agent.dto.AttachmentResponse(id, name, "image/png", 10,
                        com.duckutils.agent.enums.AttachmentKind.IMAGE),
                new com.duckutils.agent.dto.AgentAttachment(id, name, "image/png",
                        com.duckutils.agent.enums.AttachmentKind.IMAGE, "chat-attachments", id + ".png"));
    }

    @Test
    void prepareLinksTheAttachmentsToTheNewUserMessageAndSendsThemToTheAgent() {
        ownConversationWith(List.of());
        UUID a = UUID.randomUUID();
        UUID b = UUID.randomUUID();
        when(attachments.link(eq(userId), any(), eq(List.of(a, b)))).thenReturn(List.of(view(a, "a.png"), view(b, "b.png")));

        PreparedReply reply = service.prepare(userId, conversationId, "look", null, List.of(a, b));

        var messageId = org.mockito.ArgumentCaptor.forClass(UUID.class);
        verify(attachments).link(eq(userId), messageId.capture(), eq(List.of(a, b)));
        assertThat(messageId.getValue()).isEqualTo(reply.userMessage().id());
        assertThat(reply.userMessage().attachments()).extracting("fileName").containsExactly("a.png", "b.png");
        assertThat(reply.request().messages().get(0).attachments()).extracting("id").containsExactly(a, b);
        assertThat(reply.request().messages().get(0).attachments().get(0).bucket()).isEqualTo("chat-attachments");
    }

    @Test
    void aMessageOfOnlyAttachmentsIsSavedWithEmptyText() {
        ownConversationWith(List.of());
        UUID a = UUID.randomUUID();
        when(attachments.link(eq(userId), any(), eq(List.of(a)))).thenReturn(List.of(view(a, "a.png")));

        PreparedReply reply = service.prepare(userId, conversationId, "", null, List.of(a));

        assertThat(reply.userMessage().content()).isEmpty();
        assertThat(reply.userMessage().attachments()).extracting("fileName").containsExactly("a.png");
        assertThat(reply.request().messages().get(0).attachments()).extracting("id").containsExactly(a);
    }

    @Test
    void prepareFailsWhenAnAttachmentCannotBeLinked() {
        ownConversationWith(List.of());
        UUID a = UUID.randomUUID();
        when(attachments.link(any(), any(), any())).thenThrow(new ResourceNotFoundException("Attachment not found: " + a));

        assertThatThrownBy(() -> service.prepare(userId, conversationId, "look", null, List.of(a)))
                .isInstanceOf(ResourceNotFoundException.class);
        verify(agent, never()).streamReply(any(), any(), any());
    }

    @Test
    void prepareKeepsTheAttachmentsOfEarlierUserMessagesInTheHistory() {
        AgentConversationMessage q1 = message(MessageRole.USER, MessageStatus.COMPLETED, "q1");
        AgentConversationMessage a1 = message(MessageRole.ASSISTANT, MessageStatus.COMPLETED, "a1");
        ownConversationWith(List.of(q1, a1));
        UUID file = UUID.randomUUID();
        when(attachments.ofMessages(List.of(q1.getId()))).thenReturn(Map.of(q1.getId(), List.of(view(file, "old.png"))));

        PreparedReply reply = service.prepare(userId, conversationId, "q2", null);

        var history = reply.request().messages();
        assertThat(history.get(0).attachments()).extracting("id").containsExactly(file);
        assertThat(history.get(1).attachments()).isEmpty();
        assertThat(history.get(2).attachments()).isEmpty();
    }

    @Test
    void prepareMarksTheFirstMessageAndUsesTheDefaultModelWhenBlank() {
        ownConversationWith(List.of());

        PreparedReply reply = service.prepare(userId, conversationId, "hello", "  ");

        assertThat(reply.firstMessage()).isTrue();
        assertThat(reply.request().modelId()).isNull();
    }

    @Test
    void prepareRejectsAnotherUsersConversation() {
        when(conversations.findByIdAndUserId(conversationId, userId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.prepare(userId, conversationId, "x", null))
                .isInstanceOf(ResourceNotFoundException.class);
        verify(messages, never()).saveAndFlush(any());
    }

    @Test
    void prepareRejectsASecondSendWhileAReplyRuns() {
        when(conversations.findByIdAndUserId(conversationId, userId)).thenReturn(Optional.of(conversation()));
        when(messages.existsByAgentConversationIdAndStatus(conversationId, MessageStatus.RUNNING)).thenReturn(true);

        assertThatThrownBy(() -> service.prepare(userId, conversationId, "x", null))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("already");
        verify(messages, never()).saveAndFlush(any());
    }

    @Test
    void prepareTurnsTheRunningIndexViolationIntoAConflict() {
        ownConversationWith(List.of());
        when(messages.saveAndFlush(any())).thenThrow(
                new org.springframework.dao.DataIntegrityViolationException("uq_agent_conversation_messages_running"));

        assertThatThrownBy(() -> service.prepare(userId, conversationId, "x", null))
                .isInstanceOf(ApiException.class);
    }

    // stream

    @Test
    void streamSendsTheEventsInOrderAndSavesTheReply() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        when(conversations.setTitleIfDefault(any(), anyString(), anyString(), any())).thenReturn(1);
        when(agent.suggestTitle(any(), eq("hi"), anyList(), any())).thenReturn(Optional.of("\"Greeting\""));
        org.mockito.Mockito.doAnswer(call -> {
            java.util.function.Consumer<String> onDelta = call.getArgument(1);
            onDelta.accept("Hel");
            onDelta.accept("lo");
            return null;
        }).when(agent).streamReply(any(), any(), any());
        PreparedReply reply = service.prepare(userId, conversationId, "hi", null);
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        assertThat(sink.events).containsExactly("message_started", "title", "delta", "delta", "completed");
        assertThat(((Map<?, ?>) sink.data.get(0)).get("assistantMessageId")).isEqualTo(reply.assistantMessageId());
        assertThat(((Map<?, ?>) sink.data.get(1)).get("title")).isEqualTo("Greeting");
        assertThat(((Map<?, ?>) sink.data.get(2)).get("text")).isEqualTo("Hel");
        verify(messages).finish(eq(reply.assistantMessageId()), eq("Hello"), eq(MessageStatus.COMPLETED), any(), any(), any(), any());
        assertThat(sink.completed).isTrue();
    }

    @Test
    void aRevisedAnswerReplacesTheTextSoFarAndIsSavedAtOnce() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        org.mockito.Mockito.doAnswer(call -> {
            java.util.function.Consumer<String> onDelta = call.getArgument(1);
            java.util.function.BiConsumer<String, Map<String, Object>> onToolEvent = call.getArgument(2);
            onDelta.accept("A long first draft");
            onToolEvent.accept("revised", Map.of("text", "Short"));
            // saved while the reply is still running, without waiting for the flush interval
            verify(messages).saveProgress(any(), eq("Short"), any());
            onDelta.accept(" answer");
            return null;
        }).when(agent).streamReply(any(), any(), any());
        PreparedReply reply = service.prepare(userId, conversationId, "hi", null);
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        assertThat(sink.events).containsSubsequence("delta", "revised", "delta", "completed");
        assertThat(sink.data.get(sink.events.indexOf("revised"))).isEqualTo(Map.of("text", "Short"));
        verify(messages).finish(
                eq(reply.assistantMessageId()), eq("Short answer"), eq(MessageStatus.COMPLETED), any(), any(), any(), any());
    }

    @Test
    void streamForwardsToolEventsToTheClientWithoutSavingThem() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        org.mockito.Mockito.doAnswer(call -> {
            java.util.function.BiConsumer<String, Map<String, Object>> onToolEvent = call.getArgument(2);
            onToolEvent.accept("tool_call", Map.of("tool", "calculator"));
            onToolEvent.accept("tool_result", Map.of("tool", "calculator", "ok", true));
            java.util.function.Consumer<String> onDelta = call.getArgument(1);
            onDelta.accept("42");
            return null;
        }).when(agent).streamReply(any(), any(), any());
        PreparedReply reply = service.prepare(userId, conversationId, "6*7?", null);
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        assertThat(sink.events).containsSubsequence("message_started", "tool_call", "tool_result", "delta", "completed");
        verify(messages).finish(eq(reply.assistantMessageId()), eq("42"), eq(MessageStatus.COMPLETED), any(), any(), any(), any());
    }

    @Test
    void streamAttachesAFileTheAgentMadeToTheCompletedReply() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        var made = new com.duckutils.agent.dto.AttachmentView(
                new com.duckutils.agent.dto.AttachmentResponse(
                        UUID.randomUUID(), "paper (vi).pdf", "application/pdf", 2048L,
                        com.duckutils.agent.enums.AttachmentKind.FILE),
                null);
        when(attachments.addGenerated(eq(userId), any(), eq("paper (vi).pdf"), eq("abc.pdf"), eq("application/pdf")))
                .thenReturn(made);
        org.mockito.Mockito.doAnswer(call -> {
            java.util.function.BiConsumer<String, Map<String, Object>> onToolEvent = call.getArgument(2);
            onToolEvent.accept("file", Map.of(
                    "file_name", "paper (vi).pdf", "path", "abc.pdf", "content_type", "application/pdf"));
            return null;
        }).when(agent).streamReply(any(), any(), any());
        PreparedReply reply = service.prepare(userId, conversationId, "translate", null);
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        assertThat(sink.events).containsExactly("message_started", "completed");
        var completed = (Map<?, ?>) sink.data.get(sink.data.size() - 1);
        var message = (com.duckutils.agent.dto.ConversationMessageResponse) completed.get("assistantMessage");
        assertThat(message.attachments()).containsExactly(made.info());
    }

    @Test
    void theOtherWindowsHearOfTheStartAndTheEndOfAReply() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        when(conversations.findById(conversationId)).thenReturn(Optional.of(conversation()));
        PreparedReply reply = service.prepare(userId, conversationId, "hi", null);
        verify(events).changed(userId, conversationId);

        service.start(reply, new RecordingSink());

        verify(events, org.mockito.Mockito.times(2)).changed(userId, conversationId);
    }

    @Test
    void aQuestionTheReplyEndedWithIsSavedAndSentWithTheCompletedReply() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        org.mockito.Mockito.doAnswer(call -> {
            java.util.function.BiConsumer<String, Map<String, Object>> onToolEvent = call.getArgument(2);
            onToolEvent.accept("question", Map.of("question", "Which tone?", "options", List.of("Formal", "Casual")));
            java.util.function.Consumer<String> onDelta = call.getArgument(1);
            onDelta.accept("Which tone?");
            return null;
        }).when(agent).streamReply(any(), any(), any());
        PreparedReply reply = service.prepare(userId, conversationId, "write an email", null);
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        assertThat(sink.events).containsSubsequence("message_started", "question", "delta", "completed");
        var completed = (Map<?, ?>) sink.data.get(sink.data.size() - 1);
        var message = (com.duckutils.agent.dto.ConversationMessageResponse) completed.get("assistantMessage");
        assertThat(message.question().toString())
                .isEqualTo("{\"question\":\"Which tone?\",\"options\":[\"Formal\",\"Casual\"]}");
    }

    @Test
    void aFileThatCannotBeAttachedDoesNotFailTheReply() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        when(attachments.addGenerated(any(), any(), any(), any(), any())).thenThrow(new IllegalStateException("gone"));
        org.mockito.Mockito.doAnswer(call -> {
            java.util.function.BiConsumer<String, Map<String, Object>> onToolEvent = call.getArgument(2);
            onToolEvent.accept("file", Map.of("file_name", "a.pdf", "path", "a.pdf", "content_type", "application/pdf"));
            return null;
        }).when(agent).streamReply(any(), any(), any());
        PreparedReply reply = service.prepare(userId, conversationId, "hi", null);
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        assertThat(sink.events).contains("completed").doesNotContain("error");
    }

    @Test
    void streamFlushesTheTextSoFarWhenTheIntervalPasses() {
        properties.setFlushInterval(Duration.ZERO);
        ownConversationWith(List.of(message(MessageRole.USER, MessageStatus.COMPLETED, "q"),
                message(MessageRole.ASSISTANT, MessageStatus.COMPLETED, "a")));
        finishReturnsTheRow();
        org.mockito.Mockito.doAnswer(call -> {
            java.util.function.Consumer<String> onDelta = call.getArgument(1);
            onDelta.accept("ab");
            onDelta.accept("cd");
            return null;
        }).when(agent).streamReply(any(), any(), any());
        PreparedReply reply = service.prepare(userId, conversationId, "hi", null);

        service.start(reply, new RecordingSink());

        verify(messages).saveProgress(eq(reply.assistantMessageId()), eq("ab"), any());
        verify(messages).saveProgress(eq(reply.assistantMessageId()), eq("abcd"), any());
    }

    @Test
    void streamFallsBackToTheFirstMessageWhenTheTitleEndpointReturnsNoTitle() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        when(conversations.setTitleIfDefault(any(), anyString(), anyString(), any())).thenReturn(1);
        when(agent.suggestTitle(userId, "hello", List.of(), null)).thenReturn(Optional.empty());
        PreparedReply reply = service.prepare(userId, conversationId, "hello", null);
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        assertThat(sink.events).containsExactly("message_started", "title", "completed");
        assertThat(sink.data.get(1)).isEqualTo(Map.of("title", "hello"));
        verify(conversations).setTitleIfDefault(eq(conversationId), eq("hello"),
                eq(AgentConversation.DEFAULT_TITLE), any());
    }

    @Test
    void aFirstMessageOfOnlyAttachmentsAsksForATitleFromTheFileNames() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        UUID a = UUID.randomUUID();
        UUID b = UUID.randomUUID();
        when(attachments.link(eq(userId), any(), eq(List.of(a, b)))).thenReturn(List.of(view(a, "a b.pdf"), view(b, "c.png")));
        when(conversations.setTitleIfDefault(any(), anyString(), anyString(), any())).thenReturn(1);
        when(agent.suggestTitle(userId, "", List.of("a b.pdf", "c.png"), null))
                .thenReturn(Optional.of("Attached files: a b.pdf, c.png"));
        PreparedReply reply = service.prepare(userId, conversationId, "", null, List.of(a, b));
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        assertThat(sink.data.get(1)).isEqualTo(Map.of("title", "Attached files: a b.pdf, c.png"));
        verify(conversations).setTitleIfDefault(eq(conversationId), eq("Attached files: a b.pdf, c.png"),
                eq(AgentConversation.DEFAULT_TITLE), any());
    }

    @Test
    void aFirstMessageWithNeitherTextNorFileNamesKeepsTheDefaultTitle() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        PreparedReply reply = service.prepare(userId, conversationId, "", null);
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        verify(agent, never()).suggestTitle(any(), anyString(), anyList(), any());
        assertThat(sink.events).doesNotContain("title");
    }

    @Test
    void streamFallsBackToTheFirstMessageWhenTheTitleCallFails() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        when(conversations.setTitleIfDefault(any(), anyString(), anyString(), any())).thenReturn(1);
        when(agent.suggestTitle(any(), anyString(), anyList(), any())).thenThrow(new AgentCallException("down", false, null));
        properties.setMaxTitleLength(10);
        PreparedReply reply = service.prepare(userId, conversationId, "  a very\nlong   question here ", null);
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        verify(conversations).setTitleIfDefault(eq(conversationId), eq("a very lo…"),
                eq(AgentConversation.DEFAULT_TITLE), any());
    }

    @Test
    void streamDoesNotEmitAnAutomaticTitleWhenTheConditionalWriteMisses() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        when(agent.suggestTitle(userId, "hello", List.of(), null)).thenReturn(Optional.of("Greeting"));
        when(conversations.setTitleIfDefault(eq(conversationId), eq("Greeting"),
                eq(AgentConversation.DEFAULT_TITLE), any())).thenReturn(0);
        PreparedReply reply = service.prepare(userId, conversationId, "hello", null);
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        verify(conversations).setTitleIfDefault(eq(conversationId), eq("Greeting"),
                eq(AgentConversation.DEFAULT_TITLE), any());
        assertThat(sink.events).containsExactly("message_started", "completed");
    }

    // a Claude model names the conversation

    /** The agent sends these title events while the reply runs, then the answer. */
    private void agentSendsTitleEvents(Map<String, Object>... titleEvents) {
        org.mockito.Mockito.doAnswer(call -> {
            java.util.function.Consumer<String> onDelta = call.getArgument(1);
            java.util.function.BiConsumer<String, Map<String, Object>> onEvent = call.getArgument(2);
            onDelta.accept("answer");
            for (Map<String, Object> titleEvent : titleEvents) {
                onEvent.accept("title", titleEvent);
            }
            return null;
        }).when(agent).streamReply(any(), any(), any());
    }

    @Test
    void aClaudeModelNamesTheConversationWithTheTitleEvent() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        when(conversations.setTitleIfDefault(any(), anyString(), anyString(), any())).thenReturn(1);
        agentSendsTitleEvents(Map.of("title", "\"Greeting\""));
        PreparedReply reply = service.prepare(userId, conversationId, "hello there", "claude/claude-opus");
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        // the start of the first message first, then the model's title over it; no call to the title endpoint
        verify(agent, never()).suggestTitle(any(), anyString(), anyList(), any());
        var order = org.mockito.Mockito.inOrder(conversations);
        order.verify(conversations).setTitleIfDefault(eq(conversationId), eq("hello there"),
                eq(AgentConversation.DEFAULT_TITLE), any());
        order.verify(conversations).setTitleIfDefault(eq(conversationId), eq("Greeting"), eq("hello there"), any());
        assertThat(sink.events).containsExactly("message_started", "title", "delta", "title", "completed");
        assertThat(sink.data.get(0)).isNotNull();
        assertThat(sink.data.get(1)).isEqualTo(Map.of("title", "hello there"));
        assertThat(sink.data.get(3)).isEqualTo(Map.of("title", "Greeting"));
        // the other windows hear of the new message, and of each of the two titles
        verify(events, org.mockito.Mockito.times(3)).changed(userId, conversationId);
    }

    @Test
    void aRenameByTheUserMeanwhileIsNeverOverwritten() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        // the stored title is compared in the update itself: it no longer is the temporary one
        when(conversations.setTitleIfDefault(eq(conversationId), eq("hello there"), eq(AgentConversation.DEFAULT_TITLE), any()))
                .thenReturn(1);
        when(conversations.setTitleIfDefault(eq(conversationId), eq("Greeting"), eq("hello there"), any())).thenReturn(0);
        agentSendsTitleEvents(Map.of("title", "Greeting"));
        PreparedReply reply = service.prepare(userId, conversationId, "hello there", "claude/claude-sonnet");
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        // the browser is not told of a title that was not stored, and the title endpoint is not asked either
        assertThat(sink.events).containsExactly("message_started", "title", "delta", "completed");
        verify(conversations, org.mockito.Mockito.times(2)).setTitleIfDefault(any(), anyString(), anyString(), any());
        verify(agent, never()).suggestTitle(any(), anyString(), anyList(), any());
    }

    @Test
    void onlyTheFirstTitleEventCounts() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        when(conversations.setTitleIfDefault(any(), anyString(), anyString(), any())).thenReturn(1);
        agentSendsTitleEvents(Map.of("title", "First"), Map.of("title", "Second"));
        PreparedReply reply = service.prepare(userId, conversationId, "hello there", "claude/claude-haiku");

        service.start(reply, new RecordingSink());

        verify(conversations).setTitleIfDefault(eq(conversationId), eq("First"), eq("hello there"), any());
        verify(conversations, never()).setTitleIfDefault(any(), eq("Second"), anyString(), any());
    }

    @Test
    void theModelsTitleHasTheLongestAllowedLength() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        when(conversations.setTitleIfDefault(any(), anyString(), anyString(), any())).thenReturn(1);
        properties.setMaxTitleLength(10);
        agentSendsTitleEvents(Map.of("title", "A title that is much too long"));
        PreparedReply reply = service.prepare(userId, conversationId, "hi", "claude/claude-opus");

        service.start(reply, new RecordingSink());

        verify(conversations).setTitleIfDefault(eq(conversationId), eq("A title t…"), eq("hi"), any());
    }

    @Test
    void withoutATitleEventTheTitleEndpointIsAskedOnceAfterTheAnswer() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        when(conversations.setTitleIfDefault(any(), anyString(), anyString(), any())).thenReturn(1);
        when(agent.suggestTitle(userId, "hello there", List.of(), "claude/claude-opus")).thenReturn(Optional.of("Greeting"));
        agentSendsTitleEvents();
        PreparedReply reply = service.prepare(userId, conversationId, "hello there", "claude/claude-opus");
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        verify(agent, org.mockito.Mockito.times(1)).suggestTitle(any(), anyString(), anyList(), any());
        verify(conversations).setTitleIfDefault(eq(conversationId), eq("Greeting"), eq("hello there"), any());
        // after the answer, so a slow title call never holds it back
        assertThat(sink.events).containsExactly("message_started", "title", "delta", "completed", "title");
        assertThat(sink.data.get(4)).isEqualTo(Map.of("title", "Greeting"));
    }

    @Test
    void anEmptyOrOddTitleEventCountsAsNone() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        when(conversations.setTitleIfDefault(any(), anyString(), anyString(), any())).thenReturn(1);
        when(agent.suggestTitle(any(), anyString(), anyList(), any())).thenReturn(Optional.of("Greeting"));
        agentSendsTitleEvents(Map.of("title", "   "), Map.of("title", 5), Map.of());
        PreparedReply reply = service.prepare(userId, conversationId, "hello there", "claude/claude-opus");

        service.start(reply, new RecordingSink());

        verify(conversations, never()).setTitleIfDefault(any(), eq("5"), anyString(), any());
        verify(agent, org.mockito.Mockito.times(1)).suggestTitle(any(), anyString(), anyList(), any());
        verify(conversations).setTitleIfDefault(eq(conversationId), eq("Greeting"), eq("hello there"), any());
    }

    @Test
    void whenTheLastTitleCallFailsTheTemporaryTitleStays() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        when(conversations.setTitleIfDefault(any(), anyString(), anyString(), any())).thenReturn(1);
        when(agent.suggestTitle(any(), anyString(), anyList(), any())).thenThrow(new AgentCallException("down", false, null));
        agentSendsTitleEvents();
        PreparedReply reply = service.prepare(userId, conversationId, "hello there", "claude/claude-opus");
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        verify(conversations, org.mockito.Mockito.times(1)).setTitleIfDefault(any(), anyString(), anyString(), any());
        assertThat(sink.events).containsExactly("message_started", "title", "delta", "completed");
    }

    @Test
    void aClaudeReplyAfterTheFirstMessageDoesNotRetitle() {
        ownConversationWith(List.of(message(MessageRole.USER, MessageStatus.COMPLETED, "q"),
                message(MessageRole.ASSISTANT, MessageStatus.COMPLETED, "a")));
        finishReturnsTheRow();
        agentSendsTitleEvents(Map.of("title", "Surprise"));
        PreparedReply reply = service.prepare(userId, conversationId, "again", "claude/claude-opus");
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        assertThat(sink.events).containsExactly("message_started", "delta", "completed");
        verify(conversations, never()).setTitleIfDefault(any(), anyString(), anyString(), any());
        verify(agent, never()).suggestTitle(any(), anyString(), anyList(), any());
    }

    @Test
    void aNormalModelKeepsTodaysFlowAndIgnoresATitleEvent() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        when(conversations.setTitleIfDefault(any(), anyString(), anyString(), any())).thenReturn(1);
        when(agent.suggestTitle(userId, "hello there", List.of(), "gpt")).thenReturn(Optional.of("Greeting"));
        agentSendsTitleEvents(Map.of("title", "Not for you"));
        PreparedReply reply = service.prepare(userId, conversationId, "hello there", "gpt");
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        // titled before the reply by the title endpoint, once, and nothing after it
        assertThat(sink.events).containsExactly("message_started", "title", "delta", "completed");
        assertThat(sink.data.get(1)).isEqualTo(Map.of("title", "Greeting"));
        verify(agent, org.mockito.Mockito.times(1)).suggestTitle(any(), anyString(), anyList(), any());
        verify(conversations, org.mockito.Mockito.times(1)).setTitleIfDefault(any(), anyString(), anyString(), any());
    }

    @Test
    void noTitleEventAfterTheFirstMessage() {
        ownConversationWith(List.of(message(MessageRole.USER, MessageStatus.COMPLETED, "q"),
                message(MessageRole.ASSISTANT, MessageStatus.COMPLETED, "a")));
        finishReturnsTheRow();
        PreparedReply reply = service.prepare(userId, conversationId, "again", null);
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        assertThat(sink.events).doesNotContain("title");
        verify(agent, never()).suggestTitle(any(), anyString(), anyList(), any());
    }

    @Test
    void agentFailureSavesAFailedReplyAndSendsAnError() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        org.mockito.Mockito.doAnswer(call -> {
            java.util.function.Consumer<String> onDelta = call.getArgument(1);
            onDelta.accept("par");
            throw new AgentCallException("boom", false, null);
        }).when(agent).streamReply(any(), any(), any());
        PreparedReply reply = service.prepare(userId, conversationId, "hi", null);
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        assertThat(sink.events).containsExactly("message_started", "delta", "error");
        assertThat(sink.data.get(2))
                .isEqualTo(Map.of("code", "502000", "message", ConversationReplyServiceImpl.FAILED_MESSAGE));
        verify(messages).finish(eq(reply.assistantMessageId()), eq("par"), eq(MessageStatus.FAILED),
                eq(ConversationReplyServiceImpl.FAILED_MESSAGE), any(), any(), any());
        assertThat(sink.completed).isTrue();
    }

    @Test
    void theReplyIsSavedEvenWhenTheClientIsGone() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        org.mockito.Mockito.doAnswer(call -> {
            java.util.function.Consumer<String> onDelta = call.getArgument(1);
            onDelta.accept("kept");
            return null;
        }).when(agent).streamReply(any(), any(), any());
        PreparedReply reply = service.prepare(userId, conversationId, "hi", null);
        RecordingSink sink = new RecordingSink();
        sink.broken = true;

        service.start(reply, sink);

        verify(messages).finish(eq(reply.assistantMessageId()), eq("kept"), eq(MessageStatus.COMPLETED), any(), any(), any(), any());
    }

    @Test
    void aDeletedConversationEndsQuietly() {
        ownConversationWith(List.of());
        when(messages.finish(any(), anyString(), any(), any(), any(), any(), any())).thenReturn(0);
        PreparedReply reply = service.prepare(userId, conversationId, "hi", null);
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        assertThat(sink.events).containsExactly("message_started");
        assertThat(sink.completed).isTrue();
    }

    // orphans

    @Test
    void failOrphansMarksRunningRepliesFailed() {
        AgentConversationMessage orphan = message(MessageRole.ASSISTANT, MessageStatus.RUNNING, "partial");
        when(messages.findByStatusAndUpdatedAtBefore(eq(MessageStatus.RUNNING), any())).thenReturn(List.of(orphan));
        finishReturnsTheRow();

        assertThat(service.failOrphans()).isEqualTo(1);

        verify(messages).finish(eq(orphan.getId()), eq("partial"), eq(MessageStatus.FAILED),
                eq(ConversationReplyServiceImpl.ORPHANED_MESSAGE), any(), any(), any());
    }

    @Test
    void failOrphansLeavesRepliesThatAreStreaming() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        PreparedReply reply = service.prepare(userId, conversationId, "hi", null);
        AgentConversationMessage running = message(MessageRole.ASSISTANT, MessageStatus.RUNNING, "so far");
        running.setId(reply.assistantMessageId());
        when(messages.findByStatusAndUpdatedAtBefore(eq(MessageStatus.RUNNING), any())).thenReturn(List.of(running));
        org.mockito.Mockito.doAnswer(call -> {
            // while the reply streams, the scheduler runs
            assertThat(service.failOrphans()).isZero();
            return null;
        }).when(agent).streamReply(any(), any(), any());

        service.start(reply, new RecordingSink());

        verify(messages, never()).finish(any(), anyString(), eq(MessageStatus.FAILED), eq(ConversationReplyServiceImpl.ORPHANED_MESSAGE), any(), any(), any());
    }

    // client tools

    private PreparedReply commandLineReply() {
        return service.prepare(userId, conversationId, "fix it", null, List.of(), null,
                List.of("read_file", "read_file", "edit_file"));
    }

    @Test
    void theClientToolsOfAMessageGoToTheAgentOnce() {
        ownConversationWith(List.of());

        assertThat(commandLineReply().request().clientTools()).containsExactly("read_file", "edit_file");
        assertThat(service.prepare(userId, conversationId, "hi", null).request().clientTools()).isEmpty();
    }

    @Test
    void aBrowserThatDropsMidReplyDoesNotStopItWhateverSendingThrows() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        RecordingSink sink = new RecordingSink() {
            @Override
            public void send(String event, Object payload) throws IOException {
                if (broken) {
                    throw new NullPointerException("the connection was already recycled");
                }
                super.send(event, payload);
            }

            @Override
            public void keepalive() throws IOException {
                throw new IOException("client gone");
            }
        };
        org.mockito.Mockito.doAnswer(call -> {
            java.util.function.Consumer<String> onDelta = call.getArgument(1);
            java.util.function.BiConsumer<String, java.util.Map<String, Object>> onToolEvent = call.getArgument(2);
            onDelta.accept("Hel");
            sink.broken = true;
            onToolEvent.accept("keepalive", java.util.Map.of());
            onDelta.accept("lo");
            return null;
        }).when(agent).streamReply(any(), any(), any());
        PreparedReply reply = service.prepare(userId, conversationId, "hi", null);

        service.start(reply, sink);

        verify(messages).finish(eq(reply.assistantMessageId()), eq("Hello"), eq(MessageStatus.COMPLETED), any(), any(), any(), any());
    }

    @Test
    void aCommandLineReplyIsStoppedWhenTheClientIsGone() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        boolean[] wentOn = {false};
        org.mockito.Mockito.doAnswer(call -> {
            java.util.function.BiConsumer<String, java.util.Map<String, Object>> onToolEvent = call.getArgument(2);
            onToolEvent.accept("keepalive", java.util.Map.of()); // throws: this cancels the run in the agent
            wentOn[0] = true;
            return null;
        }).when(agent).streamReply(any(), any(), any());
        PreparedReply reply = commandLineReply();
        RecordingSink sink = new RecordingSink();
        sink.broken = true;

        service.start(reply, sink);

        assertThat(wentOn[0]).isFalse();
        verify(messages).finish(eq(reply.assistantMessageId()), eq(""), eq(MessageStatus.FAILED),
                eq(ConversationReplyServiceImpl.FAILED_MESSAGE), any(), any(), any());
    }

    @Test
    void theResultOfAClientToolGoesToTheRunningReplyOfTheUser() {
        ownConversationWith(List.of());
        AgentConversationMessage running = message(MessageRole.ASSISTANT, MessageStatus.RUNNING, "");
        when(messages.findById(running.getId())).thenReturn(Optional.of(running));
        var result = new com.duckutils.agent.dto.ClientToolResultRequest("c1", "ok", "text");

        service.submitToolResult(userId, conversationId, running.getId(), result);

        verify(agent).submitToolResult(userId, running.getId(), result);
    }

    @Test
    void theResultOfAClientToolIsRefusedForAnythingButTheUsersRunningReply() {
        ownConversationWith(List.of());
        AgentConversationMessage finished = message(MessageRole.ASSISTANT, MessageStatus.COMPLETED, "a");
        AgentConversationMessage userMessage = message(MessageRole.USER, MessageStatus.RUNNING, "q");
        AgentConversationMessage elsewhere = message(MessageRole.ASSISTANT, MessageStatus.RUNNING, "");
        elsewhere.setAgentConversationId(UUID.randomUUID());
        for (AgentConversationMessage stored : List.of(finished, userMessage, elsewhere)) {
            when(messages.findById(stored.getId())).thenReturn(Optional.of(stored));
        }
        var result = new com.duckutils.agent.dto.ClientToolResultRequest("c1", "ok", "text");

        assertThatThrownBy(() -> service.submitToolResult(UUID.randomUUID(), conversationId, finished.getId(), result))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.submitToolResult(userId, conversationId, userMessage.getId(), result))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.submitToolResult(userId, conversationId, elsewhere.getId(), result))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.submitToolResult(userId, conversationId, finished.getId(), result))
                .isInstanceOf(ApiException.class);
        verify(agent, never()).submitToolResult(any(), any(), any());
    }

    @Test
    void theConversationIdAndAModelIdWithASlashGoToTheAgentAndAreStored() {
        ownConversationWith(List.of());

        PreparedReply reply = service.prepare(userId, conversationId, "hi", "claude/claude-opus");

        assertThat(reply.request().conversationId()).isEqualTo(conversationId);
        assertThat(reply.request().modelId()).isEqualTo("claude/claude-opus");
        var saved = org.mockito.ArgumentCaptor.forClass(AgentConversationMessage.class);
        verify(messages, org.mockito.Mockito.times(2)).saveAndFlush(saved.capture());
        assertThat(saved.getAllValues().get(1).getModelId()).isEqualTo("claude/claude-opus");
    }

    @Test
    void browserConnectedGoesToTheAgentRequest() {
        ownConversationWith(List.of());

        assertThat(service.prepare(userId, conversationId, "hi", null, List.of(), null, null, true)
                .request().browserConnected()).isTrue();
        assertThat(service.prepare(userId, conversationId, "hi", null).request().browserConnected()).isFalse();
    }

    @Test
    void theResultOfABrowserActionGoesOnlyToTheRunningReplyOfTheUser() {
        ownConversationWith(List.of());
        AgentConversationMessage running = message(MessageRole.ASSISTANT, MessageStatus.RUNNING, "");
        AgentConversationMessage finished = message(MessageRole.ASSISTANT, MessageStatus.COMPLETED, "a");
        when(messages.findById(running.getId())).thenReturn(Optional.of(running));
        when(messages.findById(finished.getId())).thenReturn(Optional.of(finished));
        var result = new com.duckutils.agent.dto.BrowserResultRequest("b1", true, null, null, null, "text", null, null);

        service.submitBrowserResult(userId, conversationId, running.getId(), result);

        verify(agent).submitBrowserResult(userId, running.getId(), result);
        assertThatThrownBy(() -> service.submitBrowserResult(UUID.randomUUID(), conversationId, running.getId(), result))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.submitBrowserResult(userId, conversationId, finished.getId(), result))
                .isInstanceOf(ApiException.class);
        verify(agent, never()).submitBrowserResult(eq(finished.getId()), any(), any());
    }

    @Test
    @SuppressWarnings("unchecked")
    void theLastInputAndOutputCountsAreSavedAndSentWithTheCompletedReply() {
        ownConversationWith(List.of());
        AgentConversationMessage row = message(MessageRole.ASSISTANT, MessageStatus.COMPLETED, "done");
        when(messages.finish(any(), anyString(), any(), any(), any(), any(), any())).thenAnswer(call -> {
            row.setInputTokens(call.getArgument(4));
            row.setOutputTokens(call.getArgument(5));
            row.setCompletedAt(call.getArgument(6));
            return 1;
        });
        when(messages.findById(any())).thenReturn(Optional.of(row));
        org.mockito.Mockito.doAnswer(call -> {
            java.util.function.BiConsumer<String, Map<String, Object>> onToolEvent = call.getArgument(2);
            onToolEvent.accept("usage", Map.of("input_tokens", 80, "output_tokens", 20, "total_tokens", 100));
            onToolEvent.accept("usage", Map.of("input_tokens", 190, "output_tokens", 60, "total_tokens", 250));
            return null;
        }).when(agent).streamReply(any(), any(), any());
        PreparedReply reply = service.prepare(userId, conversationId, "hi", null);
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        verify(messages).finish(eq(reply.assistantMessageId()), eq(""), eq(MessageStatus.COMPLETED), any(),
                eq(190L), eq(60L), any());
        var completed = (Map<String, Object>) sink.data.get(sink.data.size() - 1);
        var sent = (com.duckutils.agent.dto.ConversationMessageResponse) completed.get("assistantMessage");
        assertThat(sent.inputTokens()).isEqualTo(190L);
        assertThat(sent.outputTokens()).isEqualTo(60L);
        assertThat(sent.completedAt()).isNotNull();
        assertThat(reply.userMessage().completedAt()).isNull();
        assertThat(reply.userMessage().inputTokens()).isNull();
        assertThat(reply.userMessage().outputTokens()).isNull();
    }

    @Test
    void aFailedReplyKeepsTheCountsThatArrived() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        org.mockito.Mockito.doAnswer(call -> {
            java.util.function.BiConsumer<String, Map<String, Object>> onToolEvent = call.getArgument(2);
            onToolEvent.accept("usage", Map.of("input_tokens", 30, "output_tokens", 10, "total_tokens", 40));
            throw new AgentCallException("boom", false, null);
        }).when(agent).streamReply(any(), any(), any());
        PreparedReply reply = service.prepare(userId, conversationId, "hi", null);

        service.start(reply, new RecordingSink());

        verify(messages).finish(eq(reply.assistantMessageId()), eq(""), eq(MessageStatus.FAILED), any(),
                eq(30L), eq(10L), any());
    }

    @Test
    void aReplyWithoutACountSavesNone() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        PreparedReply reply = service.prepare(userId, conversationId, "hi", null);

        service.start(reply, new RecordingSink());

        verify(messages).finish(eq(reply.assistantMessageId()), eq(""), eq(MessageStatus.COMPLETED), any(),
                org.mockito.ArgumentMatchers.isNull(), org.mockito.ArgumentMatchers.isNull(), any());
    }

    // memory

    private static com.duckutils.agent.dto.AgentMemory memoryOf(String instructions) {
        return new com.duckutils.agent.dto.AgentMemory(instructions, true, true, false, List.of());
    }

    private void agentSendsMemoryEvents(int times) {
        org.mockito.Mockito.doAnswer(call -> {
            java.util.function.BiConsumer<String, Map<String, Object>> onToolEvent = call.getArgument(2);
            for (int i = 0; i < times; i++) {
                onToolEvent.accept("memory", Map.of("action", "add"));
            }
            return null;
        }).when(agent).streamReply(any(), any(), any());
    }

    @Test
    void theMemoryOfTheUserGoesWithTheRequestAndCountsAgainstTheContextBudget() {
        properties.setContextBudgetTokens(100);
        ownConversationWith(List.of(
                message(MessageRole.USER, MessageStatus.COMPLETED, "first"),
                message(MessageRole.ASSISTANT, MessageStatus.COMPLETED, "a1"),
                message(MessageRole.USER, MessageStatus.COMPLETED, "x".repeat(100)),
                message(MessageRole.ASSISTANT, MessageStatus.COMPLETED, "a2")));
        assertThat(service.prepare(userId, conversationId, "hi", null).request().messages()).hasSize(5);

        var memory = memoryOf("y".repeat(360));
        when(memories.forReply(userId)).thenReturn(memory);
        PreparedReply reply = service.prepare(userId, conversationId, "hi", null);

        assertThat(reply.request().memory()).isSameAs(memory);
        assertThat(reply.request().messages()).extracting("content").containsExactly("first", "a1", "hi");
    }

    @Test
    void aMemoryChangeIsSavedThenSentAndOnlyThreeArePerReply() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        when(memories.forReply(userId)).thenReturn(memoryOf(""));
        var change = new com.duckutils.agent.dto.MemoryChange(
                "add", UUID.randomUUID(), null, "you", "t", "", "c", null, false, null);
        when(memories.apply(eq(userId), any(), any())).thenReturn(change); // no "needs_confirmation": asked
        agentSendsMemoryEvents(4);
        PreparedReply reply = service.prepare(userId, conversationId, "hi", null);
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        verify(memories, org.mockito.Mockito.times(3)).apply(eq(userId), any(), eq(new com.duckutils.agent.services.MemoryService.Reply(
                conversationId, reply.assistantMessageId())));
        assertThat(sink.events)
                .containsSubsequence("memory", "memory", "memory", "memory", "completed");
        assertThat(sink.data.get(sink.events.indexOf("memory"))).isSameAs(change);
        assertThat(((com.duckutils.agent.dto.MemoryChange) sink.data.get(sink.events.lastIndexOf("memory")))
                .action()).isEqualTo("rejected");
    }

    @Test
    void aMemoryChangeThatCannotBeSavedDoesNotFailTheReply() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        when(memories.forReply(userId)).thenReturn(memoryOf(""));
        when(memories.apply(any(), any(), any())).thenThrow(new IllegalStateException("db"));
        agentSendsMemoryEvents(1);
        PreparedReply reply = service.prepare(userId, conversationId, "hi", null);
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        assertThat(sink.events).containsSubsequence("memory", "completed").doesNotContain("error");
    }

    // token usage

    @Test
    void theLastUsageOfARequestIsCountedAndNotForwarded() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        org.mockito.Mockito.doAnswer(call -> {
            java.util.function.BiConsumer<String, Map<String, Object>> onToolEvent = call.getArgument(2);
            onToolEvent.accept("usage", Map.of("total_tokens", 100));
            onToolEvent.accept("usage", Map.of("total_tokens", 250));
            return null;
        }).when(agent).streamReply(any(), any(), any());
        PreparedReply reply = service.prepare(userId, conversationId, "hi", null);
        RecordingSink sink = new RecordingSink();

        service.start(reply, sink);

        assertThat(sink.events).contains("completed").doesNotContain("usage");
        verify(usageLimits).record(userId, 250);
    }

    @Test
    void usageIsCountedWhenTheReplyFailsOrTheClientIsGone() {
        ownConversationWith(List.of());
        finishReturnsTheRow();
        org.mockito.Mockito.doAnswer(call -> {
            java.util.function.BiConsumer<String, Map<String, Object>> onToolEvent = call.getArgument(2);
            onToolEvent.accept("usage", Map.of("total_tokens", 40));
            throw new IllegalStateException("broken");
        }).when(agent).streamReply(any(), any(), any());
        PreparedReply reply = service.prepare(userId, conversationId, "hi", null);
        RecordingSink sink = new RecordingSink();
        sink.broken = true;

        service.start(reply, sink);

        verify(usageLimits).record(userId, 40);
    }

    @Test
    void aUsedUpLimitRefusesTheMessageBeforeAnythingIsSaved() {
        org.mockito.Mockito.doThrow(new com.duckutils.common.exceptions.UsageLimitReachedException("week", null))
                .when(usageLimits).requireAllowed(userId);

        assertThatThrownBy(() -> service.prepare(userId, conversationId, "hi", null))
                .isInstanceOf(com.duckutils.common.exceptions.UsageLimitReachedException.class);

        verify(messages, never()).saveAndFlush(any());
    }

    // writing the last reply again

    /** A conversation of one exchange and an earlier one; returns the messages. */
    private List<AgentConversationMessage> answered() {
        List<AgentConversationMessage> saved = List.of(
                message(MessageRole.USER, MessageStatus.COMPLETED, "first"),
                message(MessageRole.ASSISTANT, MessageStatus.COMPLETED, "one"),
                message(MessageRole.USER, MessageStatus.COMPLETED, "second"),
                message(MessageRole.ASSISTANT, MessageStatus.COMPLETED, "two"));
        when(conversations.findByIdAndUserId(conversationId, userId)).thenReturn(Optional.of(conversation()));
        when(messages.findByAgentConversationIdOrderBySeqAsc(conversationId)).thenReturn(saved);
        return saved;
    }

    @Test
    void theSameUserMessageIsAnsweredAgainWithoutBeingSavedAgain() {
        List<AgentConversationMessage> saved = answered();

        PreparedReply reply =
                service.prepareRegeneration(userId, conversationId, saved.get(3).getId(), null, false);

        assertThat(reply.userMessage().id()).isEqualTo(saved.get(2).getId());
        assertThat(reply.firstMessage()).isFalse();
        assertThat(reply.request().messages()).extracting(m -> m.content()).containsExactly("first", "one", "second");
        var captor = org.mockito.ArgumentCaptor.forClass(AgentConversationMessage.class);
        verify(messages).saveAndFlush(captor.capture()); // the reply only
        assertThat(captor.getValue().getStatus()).isEqualTo(MessageStatus.RUNNING);
        assertThat(captor.getValue().getReplacesMessageId()).isEqualTo(saved.get(3).getId());
        verify(usageLimits).requireAllowed(userId);
        verify(messages, never()).remove(any());
    }

    @Test
    void onlyTheLastReplyCanBeWrittenAgain() {
        List<AgentConversationMessage> saved = answered();

        for (int i : new int[] {1, 2}) {
            assertThatThrownBy(() -> service.prepareRegeneration(
                    userId, conversationId, saved.get(i).getId(), null, false))
                    .isInstanceOf(ApiException.class).hasMessageContaining("last reply");
        }
        assertThatThrownBy(() -> service.prepareRegeneration(userId, conversationId, UUID.randomUUID(), null, false))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.prepareRegeneration(
                UUID.randomUUID(), conversationId, saved.get(3).getId(), null, false))
                .isInstanceOf(ResourceNotFoundException.class);
        when(messages.existsByAgentConversationIdAndStatus(conversationId, MessageStatus.RUNNING)).thenReturn(true);
        assertThatThrownBy(() -> service.prepareRegeneration(
                userId, conversationId, saved.get(3).getId(), null, false))
                .hasMessageContaining("already being written");
        verify(messages, never()).saveAndFlush(any());
    }

    /** Runs a regeneration whose agent call is {@code answer}; returns the old and new reply ids. */
    private UUID[] regenerate(boolean fails) {
        List<AgentConversationMessage> saved = answered();
        UUID old = saved.get(3).getId();
        PreparedReply reply = service.prepareRegeneration(userId, conversationId, old, null, false);
        AgentConversationMessage written = message(MessageRole.ASSISTANT, MessageStatus.COMPLETED, "again");
        written.setId(reply.assistantMessageId());
        written.setReplacesMessageId(old);
        when(messages.finish(eq(written.getId()), anyString(), any(), any(), any(), any(), any())).thenReturn(1);
        when(messages.findById(written.getId())).thenReturn(Optional.of(written));
        if (fails) {
            org.mockito.Mockito.doThrow(new AgentCallException("down", false, null))
                    .when(agent).streamReply(any(), any(), any());
        }
        service.stream(reply, new RecordingSink());
        return new UUID[] {old, written.getId()};
    }

    @Test
    void theOldReplyIsRemovedOnceTheNewOneIsSaved() {
        UUID[] ids = regenerate(false);

        verify(messages).remove(ids[0]);
        verify(messages, never()).remove(ids[1]);
    }

    @Test
    void aFailedRegenerationKeepsTheOldReply() {
        UUID[] ids = regenerate(true);

        verify(messages).remove(ids[1]);
        verify(messages, never()).remove(ids[0]);
    }
}
