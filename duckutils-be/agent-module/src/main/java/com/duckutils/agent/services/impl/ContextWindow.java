package com.duckutils.agent.services.impl;

import com.duckutils.agent.dto.AgentAttachment;
import com.duckutils.agent.dto.AgentChatMessage;
import com.duckutils.agent.dto.AttachmentView;
import com.duckutils.agent.entities.AgentConversationMessage;
import com.duckutils.agent.enums.MessageRole;
import com.duckutils.agent.enums.MessageStatus;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Chooses the part of a conversation that is sent to the agent. */
final class ContextWindow {

    private ContextWindow() {
    }

    /** Rough token count: characters divided by 4, rounded up. */
    static int tokens(String text) {
        return (text.length() + 3) / 4;
    }

    /**
     * Keeps the exchanges (a user message and its completed answer) of {@code messages}, oldest first.
     * An exchange whose answer failed, stopped or is missing is dropped whole. The newest exchanges
     * that fit in {@code budgetTokens} stay, and the first exchange always stays.
     */
    static List<AgentChatMessage> select(List<AgentConversationMessage> messages, int budgetTokens) {
        return select(messages, budgetTokens, Map.of());
    }

    /** As above; each user message carries its attachments, found by message id in {@code attachments}. */
    static List<AgentChatMessage> select(
            List<AgentConversationMessage> messages, int budgetTokens, Map<UUID, List<AttachmentView>> attachments) {
        List<List<AgentChatMessage>> exchanges = new ArrayList<>();
        for (int i = 0; i + 1 < messages.size(); i++) {
            AgentConversationMessage user = messages.get(i);
            AgentConversationMessage reply = messages.get(i + 1);
            if (user.getRole() == MessageRole.USER && reply.getRole() == MessageRole.ASSISTANT) {
                if (reply.getStatus() == MessageStatus.COMPLETED && user.getStatus() == MessageStatus.COMPLETED) {
                    exchanges.add(List.of(
                            new AgentChatMessage(MessageRole.USER, user.getContent(), forAgent(attachments.get(user.getId()))),
                            new AgentChatMessage(MessageRole.ASSISTANT, reply.getContent())));
                }
                i++;
            }
        }
        if (exchanges.isEmpty()) {
            return List.of();
        }
        List<List<AgentChatMessage>> kept = new ArrayList<>();
        int used = size(exchanges.get(0));
        for (int i = exchanges.size() - 1; i >= 1; i--) {
            int cost = size(exchanges.get(i));
            if (used + cost > budgetTokens) {
                break;
            }
            used += cost;
            kept.add(exchanges.get(i));
        }
        Collections.reverse(kept);
        List<AgentChatMessage> result = new ArrayList<>(exchanges.get(0));
        kept.forEach(result::addAll);
        return result;
    }

    private static List<AgentAttachment> forAgent(List<AttachmentView> views) {
        return views == null ? List.of() : views.stream().map(AttachmentView::forAgent).toList();
    }

    private static int size(List<AgentChatMessage> exchange) {
        return exchange.stream().mapToInt(message -> tokens(message.content())).sum();
    }
}
