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
    void keepsMessagesOfTheSameRoleInARowAsImportedChatsHaveThem() {
        var messages = List.of(
                message(MessageRole.ASSISTANT, MessageStatus.COMPLETED, "hello"),
                message(MessageRole.USER, MessageStatus.COMPLETED, "u1"),
                message(MessageRole.USER, MessageStatus.COMPLETED, "u2"),
                message(MessageRole.ASSISTANT, MessageStatus.COMPLETED, "a1"),
                message(MessageRole.ASSISTANT, MessageStatus.COMPLETED, "a2"),
                message(MessageRole.USER, MessageStatus.COMPLETED, "unanswered"));

        assertThat(contents(ContextWindow.select(messages, 1000)))
                .containsExactly("hello", "u1", "u2", "a1", "a2", "unanswered");
    }

    @Test
    void aFailedAnswerAfterAnUnansweredMessageLeavesThatMessage() {
        var messages = List.of(
                message(MessageRole.USER, MessageStatus.COMPLETED, "imported"),
                message(MessageRole.USER, MessageStatus.COMPLETED, "asked"),
                message(MessageRole.ASSISTANT, MessageStatus.FAILED, "half"));

        assertThat(contents(ContextWindow.select(messages, 1000))).containsExactly("imported");
    }

    @Test
    void neverSendsMoreMessagesThanTheAgentAccepts() {
        List<AgentConversationMessage> messages = new ArrayList<>();
        for (int i = 0; i < 400; i++) {
            messages.addAll(exchange("q" + i, "a" + i));
        }

        List<String> sent = contents(ContextWindow.select(messages, 100_000));

        assertThat(sent).hasSizeLessThanOrEqualTo(ContextWindow.MAX_MESSAGES)
                .startsWith("q0", "a0")
                .endsWith("q399", "a399");
    }

    @Test
    void namesTheFilesOfAMessageThatHasNoText() {
        var user = message(MessageRole.USER, MessageStatus.COMPLETED, "");
        var file = new com.duckutils.agent.dto.AgentAttachment(
                UUID.randomUUID(), "a.png", "image/png", com.duckutils.agent.enums.AttachmentKind.IMAGE, "b", "p");
        var view = new com.duckutils.agent.dto.AttachmentView(null, file);
        var messages = List.of(user, message(MessageRole.ASSISTANT, MessageStatus.COMPLETED, ""));

        List<AgentChatMessage> sent =
                ContextWindow.select(messages, 1000, java.util.Map.of(user.getId(), List.of(view)));

        assertThat(contents(sent)).containsExactly("(attached: a.png)", "(no text)");
        assertThat(sent.get(0).attachments()).containsExactly(file);
    }

    @Test
    void emptyConversationHasNoHistory() {
        assertThat(ContextWindow.select(List.of(), 100)).isEmpty();
    }
}
