package com.duckutils.agent.services.impl;

import com.duckutils.agent.client.ConversationAgent;
import com.duckutils.agent.dto.ArtifactRefResponse;
import com.duckutils.agent.dto.ConversationMessageResponse;
import com.duckutils.agent.dto.ConversationPageResponse;
import com.duckutils.agent.dto.ConversationResponse;
import com.duckutils.agent.dto.ConversationSummaryResponse;
import com.duckutils.agent.dto.MessagePageResponse;
import com.duckutils.agent.dto.AttachmentView;
import com.duckutils.agent.dto.ModelResponse;
import com.duckutils.agent.entities.AgentConversation;
import com.duckutils.agent.entities.AgentConversationMessage;
import com.duckutils.agent.repositories.AgentConversationMessageRepository;
import com.duckutils.agent.repositories.AgentConversationRepository;
import com.duckutils.agent.services.ArtifactService;
import com.duckutils.agent.services.ConversationAttachmentService;
import com.duckutils.agent.services.ConversationEventService;
import com.duckutils.agent.services.ConversationService;
import com.duckutils.agent.exception.AgentCallException;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ConversationServiceImpl implements ConversationService {

    private static final int DEFAULT_PAGE_SIZE = 30;
    private static final int MAX_PAGE_SIZE = 100;
    /** Later than every conversation: the first page is what comes after it. */
    private static final Instant END_OF_TIME = Instant.parse("9999-12-31T00:00:00Z");
    private static final UUID LAST_ID = new UUID(-1, -1);

    private final AgentConversationRepository conversations;
    private final AgentConversationMessageRepository messages;
    private final ConversationAgent agent;
    private final ConversationAttachmentService attachments;
    private final ArtifactService artifacts;
    private final ConversationEventService events;

    @Override
    @Transactional
    public ConversationSummaryResponse create(UUID userId) {
        AgentConversation conversation = new AgentConversation();
        conversation.setId(UUID.randomUUID());
        conversation.setUserId(userId);
        events.changed(userId, conversation.getId()); // sent after the commit
        return ConversationSummaryResponse.from(conversations.saveAndFlush(conversation));
    }

    @Override
    @Transactional(readOnly = true)
    public List<ConversationSummaryResponse> list(UUID userId, String query) {
        List<AgentConversation> found = query == null || query.isBlank()
                ? conversations.findByUserIdOrderByUpdatedAtDesc(userId)
                : conversations.searchByTitle(userId, likePattern(query.trim()));
        return found.stream().map(ConversationSummaryResponse::from).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public ConversationPageResponse page(UUID userId, String query, String cursor, Integer limit) {
        int size = limit == null ? DEFAULT_PAGE_SIZE : limit;
        checkPageSize(size);
        String pattern = query == null || query.isBlank() ? "%" : likePattern(query.trim());

        // the cursor is the date and id of the last conversation of the page before
        Instant updatedAt = END_OF_TIME;
        UUID id = LAST_ID;
        if (cursor != null && !cursor.isEmpty()) {
            try {
                String[] parts = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8)
                        .split("\\|", 2);
                updatedAt = Instant.parse(parts[0]);
                id = UUID.fromString(parts[1]);
            } catch (IllegalArgumentException | DateTimeParseException | ArrayIndexOutOfBoundsException e) {
                throw badCursor();
            }
            // the database cannot hold every date that can be written
            if (updatedAt.isBefore(Instant.EPOCH) || updatedAt.isAfter(END_OF_TIME)) {
                throw badCursor();
            }
        }

        // one more than asked for tells whether there is a next page
        List<AgentConversation> found =
                conversations.findPageAfter(userId, pattern, updatedAt, id, Limit.of(size + 1));
        boolean hasMore = found.size() > size;
        List<AgentConversation> kept = hasMore ? found.subList(0, size) : found;

        String nextCursor = null;
        if (hasMore) {
            AgentConversation last = kept.getLast();
            nextCursor = Base64.getUrlEncoder().withoutPadding().encodeToString(
                    (last.getUpdatedAt() + "|" + last.getId()).getBytes(StandardCharsets.UTF_8));
        }
        return new ConversationPageResponse(kept.stream().map(ConversationSummaryResponse::from).toList(), nextCursor);
    }

    private static ApiException badCursor() {
        return new ApiException(ResponseStatus.BAD_REQUEST, "The cursor is not valid");
    }

    @Override
    @Transactional(readOnly = true)
    public ConversationResponse get(UUID userId, UUID id, Integer limit) {
        if (limit != null) {
            checkPageSize(limit);
        }
        AgentConversation conversation = find(userId, id);
        if (limit == null) {
            return response(conversation, messages.findByAgentConversationIdOrderBySeqAsc(id), false);
        }
        // one more than asked for tells whether there are older ones
        Page page = page(messages.findByAgentConversationIdOrderBySeqDesc(id, Limit.of(limit + 1)), limit);
        return response(conversation, page.messages(), page.hasMore());
    }

    @Override
    @Transactional(readOnly = true)
    public MessagePageResponse messagesBefore(UUID userId, UUID id, UUID before, Integer limit) {
        int size = limit == null ? DEFAULT_PAGE_SIZE : limit;
        checkPageSize(size);
        find(userId, id);
        AgentConversationMessage cursor = messages.findById(before)
                .filter(message -> message.getAgentConversationId().equals(id))
                .orElseThrow(() -> new ResourceNotFoundException("Message not found"));
        Page page = page(messages.findByAgentConversationIdAndSeqLessThanOrderBySeqDesc(
                id, cursor.getSeq(), Limit.of(size + 1)), size);
        return new MessagePageResponse(toResponses(page.messages()), page.hasMore());
    }

    @Override
    @Transactional(readOnly = true)
    public ConversationResponse getForAdmin(UUID id) {
        AgentConversation conversation = conversations.findById(id).orElseThrow(
                () -> new ResourceNotFoundException("Conversation not found"));
        return response(conversation, messages.findByAgentConversationIdOrderBySeqAsc(id), false);
    }

    /** Messages oldest first. */
    private record Page(List<AgentConversationMessage> messages, boolean hasMore) {
    }

    /** Turns what was read newest first, one more than {@code size} at most, into a page. */
    private static Page page(List<AgentConversationMessage> newestFirst, int size) {
        boolean hasMore = newestFirst.size() > size;
        List<AgentConversationMessage> kept = new ArrayList<>(hasMore ? newestFirst.subList(0, size) : newestFirst);
        Collections.reverse(kept);
        return new Page(kept, hasMore);
    }

    private static void checkPageSize(int limit) {
        if (limit < 1 || limit > MAX_PAGE_SIZE) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, "limit must be between 1 and " + MAX_PAGE_SIZE);
        }
    }

    private ConversationResponse response(
            AgentConversation conversation, List<AgentConversationMessage> saved, boolean hasMore) {
        return new ConversationResponse(conversation.getId(), conversation.getTitle(), toResponses(saved), hasMore);
    }

    /** With their files and documents, read in one query each. */
    private List<ConversationMessageResponse> toResponses(List<AgentConversationMessage> all) {
        // a reply being written again stands where the old one was; the old one is kept until it is saved
        Set<UUID> replaced = all.stream()
                .map(AgentConversationMessage::getReplacesMessageId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        List<AgentConversationMessage> saved = all.stream()
                .filter(message -> !replaced.contains(message.getId()))
                .toList();
        List<UUID> ids = saved.stream().map(AgentConversationMessage::getId).toList();
        Map<UUID, List<AttachmentView>> files = attachments.ofMessages(ids);
        Map<UUID, List<ArtifactRefResponse>> made = artifacts.ofMessages(ids);
        return saved.stream()
                .map(message -> ConversationMessageResponse.from(message,
                        files.getOrDefault(message.getId(), List.of()).stream().map(AttachmentView::info).toList(),
                        made.getOrDefault(message.getId(), List.of())))
                .toList();
    }

    @Override
    @Transactional
    public ConversationSummaryResponse rename(UUID userId, UUID id, String title) {
        AgentConversation conversation = find(userId, id);
        conversation.setTitle(title.trim());
        events.changed(userId, id);
        return ConversationSummaryResponse.from(conversations.saveAndFlush(conversation));
    }

    @Override
    @Transactional
    public void delete(UUID userId, UUID id) {
        conversations.delete(find(userId, id)); // the messages go with it (ON DELETE CASCADE)
        events.deleted(userId, id);
    }

    @Override
    public List<ModelResponse> listModels(UUID userId) {
        try {
            return agent.listModels(userId);
        } catch (AgentCallException e) {
            throw new ApiException(ResponseStatus.EXTERNAL_SERVICE_ERROR, "The models are not available right now");
        }
    }

    private AgentConversation find(UUID userId, UUID id) {
        return conversations.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversation not found"));
    }

    /** A LIKE pattern for "contains", with the user's own % and _ taken literally. */
    static String likePattern(String query) {
        String escaped = query.toLowerCase(Locale.ROOT)
                .replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_");
        return "%" + escaped + "%";
    }
}
