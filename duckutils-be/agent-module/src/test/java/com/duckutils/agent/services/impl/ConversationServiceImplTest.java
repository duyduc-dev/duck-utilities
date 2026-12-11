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
import com.duckutils.common.exceptions.ResourceNotFoundException;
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

    ConversationServiceImpl service;
    final UUID userId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        service = new ConversationServiceImpl(conversations, messages, agent, attachments, artifacts);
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

        ConversationResponse response = service.get(userId, conversation.getId());

        assertThat(response.title()).isEqualTo("Hello");
        assertThat(response.messages()).hasSize(1);
        assertThat(response.messages().get(0).content()).isEqualTo("hi");
        assertThat(response.messages().get(0).attachments()).isEmpty();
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

        assertThatThrownBy(() -> service.get(userId, id)).isInstanceOf(ResourceNotFoundException.class);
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
}
