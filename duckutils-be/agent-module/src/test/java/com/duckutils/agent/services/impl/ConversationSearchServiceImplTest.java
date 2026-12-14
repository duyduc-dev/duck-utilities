package com.duckutils.agent.services.impl;

import com.duckutils.agent.dto.MemorySettings;
import com.duckutils.agent.entities.AgentConversation;
import com.duckutils.agent.entities.AgentConversationMessage;
import com.duckutils.agent.enums.MessageRole;
import com.duckutils.agent.enums.MessageStatus;
import com.duckutils.agent.repositories.AgentConversationMessageRepository;
import com.duckutils.agent.repositories.AgentConversationRepository;
import com.duckutils.agent.services.MemoryService;
import com.duckutils.common.exceptions.ForbiddenException;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ConversationSearchServiceImplTest {

    final AgentConversationRepository conversations = mock(AgentConversationRepository.class);
    final AgentConversationMessageRepository messages = mock(AgentConversationMessageRepository.class);
    final MemoryService memories = mock(MemoryService.class);
    final ConversationSearchServiceImpl service =
            new ConversationSearchServiceImpl(conversations, messages, memories);
    final UUID userId = UUID.randomUUID();

    private AgentConversation conversation(String title) {
        AgentConversation conversation = new AgentConversation();
        conversation.setId(UUID.randomUUID());
        conversation.setUserId(userId);
        conversation.setTitle(title);
        conversation.setUpdatedAt(Instant.now());
        when(conversations.findById(conversation.getId())).thenReturn(Optional.of(conversation));
        return conversation;
    }

    private AgentConversationMessage message(AgentConversation conversation, MessageStatus status, String content) {
        AgentConversationMessage message = new AgentConversationMessage();
        message.setId(UUID.randomUUID());
        message.setAgentConversationId(conversation.getId());
        message.setRole(MessageRole.ASSISTANT);
        message.setStatus(status);
        message.setContent(content);
        when(messages.findById(message.getId())).thenReturn(Optional.of(message));
        return message;
    }

    @Test
    void searchesTheOwnersOtherChatsAndCutsSnippetsAroundTheWords() {
        AgentConversation current = conversation("Now");
        AgentConversation past = conversation("Deploy");
        var run = message(current, MessageStatus.RUNNING, "");
        var match = message(past, MessageStatus.COMPLETED, "a".repeat(500) + " nginx " + "b".repeat(500));
        when(memories.settings(userId)).thenReturn(new MemorySettings("", true, true, false));
        when(messages.search(eq(userId), eq(current.getId()), eq("%nginx%"), eq("%nginx%"), any(), any(), any(),
                any(), any())).thenReturn(List.of(match));
        when(conversations.findAllById(any())).thenReturn(List.of(past));

        var found = service.searchForRun(run.getId(), "Nginx", null);

        assertThat(found).singleElement().satisfies(result -> {
            assertThat(result.conversationId()).isEqualTo(past.getId());
            assertThat(result.title()).isEqualTo("Deploy");
            assertThat(result.snippets()).singleElement().satisfies(snippet -> {
                assertThat(snippet.role()).isEqualTo("assistant");
                assertThat(snippet.text()).contains("nginx").hasSizeLessThanOrEqualTo(302);
            });
        });
    }

    @Test
    void onlyARunningReplyOfAUserWhoAllowsItMaySearch() {
        AgentConversation current = conversation("Now");
        var finished = message(current, MessageStatus.COMPLETED, "x");
        var running = message(current, MessageStatus.RUNNING, "");
        when(memories.settings(userId)).thenReturn(new MemorySettings("", false, true, false));

        assertThatThrownBy(() -> service.searchForRun(UUID.randomUUID(), "q", null))
                .isInstanceOf(ForbiddenException.class);
        assertThatThrownBy(() -> service.searchForRun(finished.getId(), "q", null))
                .isInstanceOf(ForbiddenException.class);
        assertThatThrownBy(() -> service.searchForRun(running.getId(), "q", null))
                .isInstanceOf(ForbiddenException.class);
    }
}
