package com.duckutils.agent.services.impl;

import com.duckutils.agent.dto.ConversationSearchResult;
import com.duckutils.agent.entities.AgentConversation;
import com.duckutils.agent.entities.AgentConversationMessage;
import com.duckutils.agent.enums.MessageRole;
import com.duckutils.agent.enums.MessageStatus;
import com.duckutils.agent.repositories.AgentConversationMessageRepository;
import com.duckutils.agent.repositories.AgentConversationRepository;
import com.duckutils.agent.services.ConversationSearchService;
import com.duckutils.agent.services.MemoryService;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ForbiddenException;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ConversationSearchServiceImpl implements ConversationSearchService {

    static final int MAX_QUERY = 500;
    /** As many words as the query of the repository takes. */
    static final int MAX_WORDS = 6;
    private static final int DEFAULT_LIMIT = 5;
    private static final int MAX_LIMIT = 20;
    private static final int MAX_MATCHES = 200;
    private static final int MAX_SNIPPETS = 3;
    private static final int SNIPPET_LENGTH = 300;

    private final AgentConversationRepository conversations;
    private final AgentConversationMessageRepository messages;
    private final MemoryService memories;

    @Override
    @Transactional(readOnly = true)
    public List<ConversationSearchResult> searchForRun(UUID runId, String query, Integer limit) {
        AgentConversationMessage reply = messages.findById(runId)
                .filter(message -> message.getRole() == MessageRole.ASSISTANT)
                .filter(message -> message.getStatus() == MessageStatus.RUNNING)
                .orElseThrow(() -> new ForbiddenException("This run is not writing a reply"));
        UUID current = reply.getAgentConversationId();
        UUID userId = conversations.findById(current)
                .orElseThrow(() -> new ForbiddenException("The conversation of this run is gone"))
                .getUserId();
        if (!memories.settings(userId).searchChats()) {
            throw new ForbiddenException("Searching past chats is switched off");
        }
        List<String> words = words(query);
        String[] patterns = new String[MAX_WORDS];
        for (int i = 0; i < MAX_WORDS; i++) {
            patterns[i] = "%" + escape(words.get(i < words.size() ? i : 0)) + "%";
        }

        // by conversation, the newest matches first
        Map<UUID, List<AgentConversationMessage>> found = new LinkedHashMap<>();
        messages.search(userId, current, patterns[0], patterns[1], patterns[2], patterns[3], patterns[4],
                        patterns[5], Limit.of(MAX_MATCHES))
                .forEach(match -> found.computeIfAbsent(match.getAgentConversationId(), id -> new ArrayList<>())
                        .add(match));

        int max = limit == null ? DEFAULT_LIMIT : Math.max(1, Math.min(limit, MAX_LIMIT));
        Map<UUID, AgentConversation> byId = new LinkedHashMap<>();
        conversations.findAllById(found.keySet()).forEach(c -> byId.put(c.getId(), c));
        // the chats with most of the words first, then the latest
        Comparator<AgentConversation> best = Comparator
                .<AgentConversation>comparingLong(c -> matched(words, c, found.get(c.getId())))
                .thenComparing(AgentConversation::getUpdatedAt)
                .reversed();
        return byId.values().stream()
                .sorted(best)
                .limit(max)
                .map(c -> new ConversationSearchResult(c.getId(), c.getTitle(), c.getUpdatedAt(),
                        found.get(c.getId()).stream()
                                .limit(MAX_SNIPPETS)
                                .map(m -> new ConversationSearchResult.Snippet(
                                        m.getRole().value(), snippet(m.getContent(), words)))
                                .toList()))
                .toList();
    }

    private static List<String> words(String query) {
        String text = query == null ? "" : query.strip().toLowerCase(Locale.ROOT);
        if (text.isEmpty() || text.length() > MAX_QUERY) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, "q: 1 to " + MAX_QUERY + " characters are required");
        }
        List<String> words = Arrays.stream(text.split("[^\\p{L}\\p{M}\\p{N}_-]+"))
                .filter(word -> word.length() > 1)
                .distinct()
                .limit(MAX_WORDS)
                .toList();
        return words.isEmpty() ? List.of(text) : words;
    }

    private static String escape(String word) {
        return word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    private static long matched(List<String> words, AgentConversation conversation, List<AgentConversationMessage> found) {
        return words.stream()
                .filter(word -> conversation.getTitle().toLowerCase(Locale.ROOT).contains(word)
                        || found.stream().anyMatch(m -> m.getContent().toLowerCase(Locale.ROOT).contains(word)))
                .count();
    }

    /** The part of {@code content} around the first word found, or its start. */
    private static String snippet(String content, List<String> words) {
        String lower = content.toLowerCase(Locale.ROOT);
        int at = words.stream().mapToInt(lower::indexOf).filter(i -> i >= 0).min().orElse(0);
        int start = Math.max(0, Math.min(at - SNIPPET_LENGTH / 3, content.length() - SNIPPET_LENGTH));
        int end = Math.min(content.length(), start + SNIPPET_LENGTH);
        return (start > 0 ? "…" : "") + content.substring(start, end).strip() + (end < content.length() ? "…" : "");
    }
}
