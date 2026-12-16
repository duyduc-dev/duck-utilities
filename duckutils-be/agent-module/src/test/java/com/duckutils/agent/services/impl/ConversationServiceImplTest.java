package com.duckutils.agent.services.impl;

import com.duckutils.agent.client.ConversationAgent;
import com.duckutils.agent.dto.ConversationResponse;
import com.duckutils.agent.dto.ConversationSummaryResponse;
import com.duckutils.agent.entities.AgentConversation;
import com.duckutils.agent.entities.AgentConversationMessage;
import com.duckutils.agent.enums.MessageRole;
import com.duckutils.agent.enums.MessageStatus;
import com.duckutils.agent.repositories.AgentConversationMessageRepository;
import com.duckutils.agent.repositories.AgentConversationRepository;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import org.springframework.data.domain.Limit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ConversationServiceImplTest {

    @Mock AgentConversationRepository conversations;
    @Mock AgentConversationMessageRepository messages;
    @Mock ConversationAgent agent;
    @Mock com.duckutils.agent.services.ConversationAttachmentService attachments;
    @Mock com.duckutils.agent.services.ArtifactService artifacts;
    @Mock com.duckutils.agent.services.ConversationEventService events;

    ConversationServiceImpl service;
    final UUID userId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        service = new ConversationServiceImpl(conversations, messages, agent, attachments, artifacts, events);
    }

    private AgentConversation conversation(String title) {
        AgentConversation conversation = new AgentConversation();
        conversation.setId(UUID.randomUUID());
        conversation.setUserId(userId);
        conversation.setTitle(title);
        return conversation;
    }

    @Test
    void createsAConversationTitledNewChat() {
        when(conversations.saveAndFlush(any(AgentConversation.class))).thenAnswer(call -> call.getArgument(0));

        ConversationSummaryResponse created = service.create(userId);

        assertThat(created.title()).isEqualTo("New chat");
        assertThat(created.id()).isNotNull();
    }

    @Test
    void listsAllWithoutAQueryAndSearchesWithOne() {
        service.list(userId, null);
        service.list(userId, "  ");
        verify(conversations, org.mockito.Mockito.times(2)).findByUserIdOrderByUpdatedAtDesc(userId);

        service.list(userId, " Rust_100% ");
        verify(conversations).searchByTitle(userId, "%rust\\_100\\%%");
    }

    @Test
    void getReturnsTheMessagesInOrder() {
        AgentConversation conversation = conversation("Hello");
        AgentConversationMessage user = new AgentConversationMessage();
        user.setId(UUID.randomUUID());
        user.setRole(MessageRole.USER);
        user.setStatus(MessageStatus.COMPLETED);
        user.setContent("hi");
        when(conversations.findByIdAndUserId(conversation.getId(), userId)).thenReturn(Optional.of(conversation));
        when(messages.findByAgentConversationIdOrderBySeqAsc(conversation.getId())).thenReturn(List.of(user));

        ConversationResponse response = service.get(userId, conversation.getId(), null);

        assertThat(response.title()).isEqualTo("Hello");
        assertThat(response.messages()).hasSize(1);
        assertThat(response.messages().get(0).content()).isEqualTo("hi");
        assertThat(response.messages().get(0).attachments()).isEmpty();
    }

    @Test
    void aReplyBeingReplacedIsNotShown() {
        AgentConversation conversation = conversation("Hello");
        AgentConversationMessage old = new AgentConversationMessage();
        old.setId(UUID.randomUUID());
        old.setRole(MessageRole.ASSISTANT);
        old.setStatus(MessageStatus.COMPLETED);
        AgentConversationMessage again = new AgentConversationMessage();
        again.setId(UUID.randomUUID());
        again.setRole(MessageRole.ASSISTANT);
        again.setStatus(MessageStatus.RUNNING);
        again.setReplacesMessageId(old.getId());
        when(conversations.findByIdAndUserId(conversation.getId(), userId)).thenReturn(Optional.of(conversation));
        when(messages.findByAgentConversationIdOrderBySeqAsc(conversation.getId())).thenReturn(List.of(old, again));

        ConversationResponse response = service.get(userId, conversation.getId(), null);

        assertThat(response.messages()).extracting(message -> message.id()).containsExactly(again.getId());
    }

    @Test
    void renamesOnlyTheUsersConversation() {
        AgentConversation conversation = conversation("New chat");
        when(conversations.findByIdAndUserId(conversation.getId(), userId)).thenReturn(Optional.of(conversation));
        when(conversations.saveAndFlush(conversation)).thenReturn(conversation);

        ConversationSummaryResponse renamed = service.rename(userId, conversation.getId(), "  Meaning of Heaasdsad  ");

        assertThat(renamed.id()).isEqualTo(conversation.getId());
        assertThat(renamed.title()).isEqualTo("Meaning of Heaasdsad");
        verify(conversations).saveAndFlush(conversation);
    }

    @Test
    void anotherUsersConversationCannotBeRenamed() {
        UUID id = UUID.randomUUID();
        when(conversations.findByIdAndUserId(id, userId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.rename(userId, id, "Other title"))
                .isInstanceOf(ResourceNotFoundException.class);
        verify(conversations, never()).saveAndFlush(any());
    }

    @Test
    void anotherUsersConversationIsNotFound() {
        UUID id = UUID.randomUUID();
        when(conversations.findByIdAndUserId(id, userId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.get(userId, id, null)).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.delete(userId, id)).isInstanceOf(ResourceNotFoundException.class);
        verify(conversations, never()).delete(any());
    }

    @Test
    void deletesOwnConversation() {
        AgentConversation conversation = conversation("x");
        when(conversations.findByIdAndUserId(conversation.getId(), userId)).thenReturn(Optional.of(conversation));

        service.delete(userId, conversation.getId());

        verify(conversations).delete(conversation);
    }

    @Test
    void anUnavailableAgentIsABadGatewayForModels() {
        when(agent.listModels(userId)).thenThrow(new com.duckutils.agent.exception.AgentCallException("down", false, null));

        assertThatThrownBy(() -> service.listModels(userId))
                .isInstanceOf(com.duckutils.common.exceptions.ApiException.class)
                .hasMessageContaining("not available");
    }

    // pages

    private final UUID chatId = UUID.randomUUID();

    private void ownChat() {
        AgentConversation chat = conversation("Long");
        chat.setId(chatId);
        when(conversations.findByIdAndUserId(chatId, userId)).thenReturn(Optional.of(chat));
    }

    private AgentConversationMessage saved(long seq, MessageStatus status) {
        AgentConversationMessage message = new AgentConversationMessage();
        message.setId(UUID.randomUUID());
        message.setAgentConversationId(chatId);
        message.setRole(MessageRole.ASSISTANT);
        message.setStatus(status);
        message.setContent("m" + seq);
        org.springframework.test.util.ReflectionTestUtils.setField(message, "seq", seq);
        return message;
    }

    @Test
    void aLimitGivesTheNewestMessagesOldestFirstAndSaysThereAreMore() {
        ownChat();
        AgentConversationMessage running = saved(5, MessageStatus.RUNNING);
        AgentConversationMessage four = saved(4, MessageStatus.COMPLETED);
        when(messages.findByAgentConversationIdOrderBySeqDesc(chatId, Limit.of(3)))
                .thenReturn(List.of(running, four, saved(3, MessageStatus.COMPLETED)));

        ConversationResponse response = service.get(userId, chatId, 2);

        assertThat(response.messages()).extracting("content").containsExactly("m4", "m5");
        assertThat(response.messages().get(1).status()).isEqualTo(MessageStatus.RUNNING);
        assertThat(response.hasMoreMessages()).isTrue();
        // files and documents are read once, for the messages of the page only
        verify(attachments).ofMessages(List.of(four.getId(), running.getId()));
        verify(artifacts).ofMessages(List.of(four.getId(), running.getId()));
        verify(messages, never()).findByAgentConversationIdOrderBySeqAsc(any());
    }

    @Test
    void aLimitThatCoversEverythingAndNoLimitHaveNothingMore() {
        ownChat();
        List<AgentConversationMessage> both = List.of(saved(2, MessageStatus.COMPLETED), saved(1, MessageStatus.COMPLETED));
        when(messages.findByAgentConversationIdOrderBySeqDesc(chatId, Limit.of(3))).thenReturn(both);
        when(messages.findByAgentConversationIdOrderBySeqAsc(chatId)).thenReturn(List.of(both.get(1), both.get(0)));

        assertThat(service.get(userId, chatId, 2).hasMoreMessages()).isFalse();
        ConversationResponse all = service.get(userId, chatId, null);
        assertThat(all.messages()).extracting("content").containsExactly("m1", "m2");
        assertThat(all.hasMoreMessages()).isFalse();
    }

    @Test
    void olderMessagesComeFromJustBeforeTheCursorThirtyByDefault() {
        ownChat();
        AgentConversationMessage cursor = saved(9, MessageStatus.COMPLETED);
        when(messages.findById(cursor.getId())).thenReturn(Optional.of(cursor));
        when(messages.findByAgentConversationIdAndSeqLessThanOrderBySeqDesc(chatId, 9L, Limit.of(31)))
                .thenReturn(List.of(saved(8, MessageStatus.COMPLETED), saved(7, MessageStatus.COMPLETED)));

        var page = service.messagesBefore(userId, chatId, cursor.getId(), null);

        assertThat(page.items()).extracting("content").containsExactly("m7", "m8");
        assertThat(page.hasMore()).isFalse();
    }

    @Test
    void olderMessagesAreNotFoundForAnotherChatsMessageAnUnknownOneOrAnotherUsersChat() {
        ownChat();
        AgentConversationMessage elsewhere = saved(1, MessageStatus.COMPLETED);
        elsewhere.setAgentConversationId(UUID.randomUUID());
        when(messages.findById(elsewhere.getId())).thenReturn(Optional.of(elsewhere));

        assertThatThrownBy(() -> service.messagesBefore(userId, chatId, elsewhere.getId(), 10))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.messagesBefore(userId, chatId, UUID.randomUUID(), 10))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.messagesBefore(userId, UUID.randomUUID(), elsewhere.getId(), 10))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void aLimitOutsideOneToAHundredIsABadRequest() {
        for (int limit : new int[] {0, -1, 101}) {
            assertThatThrownBy(() -> service.get(userId, chatId, limit)).isInstanceOf(ApiException.class);
            assertThatThrownBy(() -> service.messagesBefore(userId, chatId, UUID.randomUUID(), limit))
                    .isInstanceOf(ApiException.class);
        }
    }

    /** The queries are made from the method names: check the names against the entity without a database. */
    @Test
    void thePageQueriesNameRealProperties() {
        for (String method : List.of(
                "findByAgentConversationIdOrderBySeqDesc",
                "findByAgentConversationIdAndSeqLessThanOrderBySeqDesc")) {
            new org.springframework.data.repository.query.parser.PartTree(method, AgentConversationMessage.class);
        }
    }
}
