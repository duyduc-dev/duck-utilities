package com.duckutils.agent.services.impl;

import com.duckutils.agent.dto.AgentChatMessage;
import com.duckutils.agent.entities.AgentConversationMessage;
import com.duckutils.agent.enums.MessageRole;
import com.duckutils.agent.enums.MessageStatus;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class ContextWindowTest {

    private static AgentConversationMessage message(MessageRole role, MessageStatus status, String content) {
        AgentConversationMessage message = new AgentConversationMessage();
        message.setId(UUID.randomUUID());
        message.setRole(role);
        message.setStatus(status);
        message.setContent(content);
        return message;
    }

    private static List<AgentConversationMessage> exchange(String user, String reply) {
        return List.of(
                message(MessageRole.USER, MessageStatus.COMPLETED, user),
                message(MessageRole.ASSISTANT, MessageStatus.COMPLETED, reply));
    }

    private static List<AgentConversationMessage> join(List<AgentConversationMessage>... parts) {
        List<AgentConversationMessage> all = new ArrayList<>();
        for (List<AgentConversationMessage> part : parts) {
            all.addAll(part);
        }
        return all;
    }

    private static List<String> contents(List<AgentChatMessage> messages) {
        return messages.stream().map(AgentChatMessage::content).toList();
    }

    @Test
    void countsCharactersDividedByFourRoundedUp() {
        assertThat(ContextWindow.tokens("")).isZero();
        assertThat(ContextWindow.tokens("abcd")).isEqualTo(1);
        assertThat(ContextWindow.tokens("abcde")).isEqualTo(2);
    }

    @Test
    @SuppressWarnings("unchecked")
    void keepsEverythingThatFits() {
        var messages = join(exchange("q1", "a1"), exchange("q2", "a2"));

        assertThat(contents(ContextWindow.select(messages, 1000))).containsExactly("q1", "a1", "q2", "a2");
    }

    @Test
    @SuppressWarnings("unchecked")
    void dropsOldestMiddleExchangesButKeepsTheFirstAndTheNewest() {
        // each exchange costs 2 tokens ("q?" and "a?" are 1 token each)
        var messages = join(exchange("q1", "a1"), exchange("q2", "a2"), exchange("q3", "a3"), exchange("q4", "a4"));

        // first (2) + newest two (4) = 6
        assertThat(contents(ContextWindow.select(messages, 6)))
                .containsExactly("q1", "a1", "q3", "a3", "q4", "a4");
    }

    @Test
    @SuppressWarnings("unchecked")
    void alwaysKeepsTheFirstExchangeEvenOverBudget() {
        var messages = join(exchange("q1".repeat(100), "a1"), exchange("q2", "a2"));

        assertThat(contents(ContextWindow.select(messages, 0))).containsExactly("q1".repeat(100), "a1");
    }

    @Test
    @SuppressWarnings("unchecked")
    void skipsExchangesThatDidNotComplete() {
        var failed = List.of(
                message(MessageRole.USER, MessageStatus.COMPLETED, "lost"),
                message(MessageRole.ASSISTANT, MessageStatus.FAILED, "half"));
        var stopped = List.of(
                message(MessageRole.USER, MessageStatus.COMPLETED, "halted"),
                message(MessageRole.ASSISTANT, MessageStatus.STOPPED, "part"));
        var messages = join(failed, exchange("q1", "a1"), stopped, exchange("q2", "a2"));

        assertThat(contents(ContextWindow.select(messages, 1000))).containsExactly("q1", "a1", "q2", "a2");
    }

    @Test
    void emptyConversationHasNoHistory() {
        assertThat(ContextWindow.select(List.of(), 100)).isEmpty();
    }
}
