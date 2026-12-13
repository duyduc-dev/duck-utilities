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

    /** The agent accepts 500 messages; one is the message being sent. */
    static final int MAX_MESSAGES = 499;

    /**
     * Keeps the exchanges (a user message and the answers that follow it) of {@code messages}, oldest first.
     * An exchange with an answer that failed or stopped is dropped whole. A message without an answer, or two of
     * one role in a row, as imported conversations have them, are kept as they are. The newest exchanges that fit
     * in {@code budgetTokens} stay, and the first exchange always stays.
     */
    static List<AgentChatMessage> select(List<AgentConversationMessage> messages, int budgetTokens) {
        return select(messages, budgetTokens, Map.of());
    }

    /** As above; each user message carries its attachments, found by message id in {@code attachments}. */
    static List<AgentChatMessage> select(
            List<AgentConversationMessage> messages, int budgetTokens, Map<UUID, List<AttachmentView>> attachments) {
        List<List<AgentChatMessage>> exchanges = new ArrayList<>();
        int i = 0;
        while (i < messages.size()) {
            List<AgentChatMessage> exchange = new ArrayList<>();
            boolean completed = true;
            do {
                AgentConversationMessage message = messages.get(i++);
                completed &= message.getStatus() == MessageStatus.COMPLETED;
                List<AgentAttachment> files = message.getRole() == MessageRole.USER
                        ? forAgent(attachments.get(message.getId())) : List.of();
                exchange.add(new AgentChatMessage(message.getRole(), text(message.getContent(), files), files));
            } while (i < messages.size() && messages.get(i).getRole() == MessageRole.ASSISTANT);
            if (completed) {
                exchanges.add(exchange);
            }
        }
        if (exchanges.isEmpty()) {
            return List.of();
        }
        List<List<AgentChatMessage>> kept = new ArrayList<>();
        int used = size(exchanges.get(0));
        int count = exchanges.get(0).size();
        for (int j = exchanges.size() - 1; j >= 1; j--) {
            int cost = size(exchanges.get(j));
            count += exchanges.get(j).size();
            if (used + cost > budgetTokens || count > MAX_MESSAGES) {
                break;
            }
            used += cost;
            kept.add(exchanges.get(j));
        }
        Collections.reverse(kept);
        List<AgentChatMessage> result = new ArrayList<>(exchanges.get(0));
        kept.forEach(result::addAll);
        return result;
    }

    /** The agent refuses an empty message; an imported one can be only files. */
    private static String text(String content, List<AgentAttachment> files) {
        if (!content.isBlank()) {
            return content;
        }
        return files.isEmpty()
                ? "(no text)"
                : "(attached: " + String.join(", ", files.stream().map(AgentAttachment::fileName).toList()) + ")";
    }

    private static List<AgentAttachment> forAgent(List<AttachmentView> views) {
        return views == null ? List.of() : views.stream().map(AttachmentView::forAgent).toList();
    }

    private static int size(List<AgentChatMessage> exchange) {
        return exchange.stream().mapToInt(message -> tokens(message.content())).sum();
    }
}
