package com.duckutils.agent.services.impl;

import com.duckutils.agent.dto.ImportConversationsRequest;
import com.duckutils.agent.dto.ImportConversationsResponse;
import com.duckutils.agent.dto.ImportResult;
import com.duckutils.agent.dto.ImportedConversation;
import com.duckutils.agent.enums.MessageRole;
import com.duckutils.agent.repositories.AgentConversationMessageRepository;
import com.duckutils.agent.repositories.AgentConversationRepository;
import com.duckutils.agent.services.ConversationAttachmentService;
import com.duckutils.agent.services.ConversationEventService;
import com.duckutils.agent.services.ConversationImportService;
import com.duckutils.common.exceptions.ApiException;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class ConversationImportServiceImpl implements ConversationImportService {

    static final int MAX_MESSAGES = 2000;
    /** Also the most the agent accepts in one message of the history. */
    static final int MAX_MESSAGE_CHARACTERS = 100_000;
    static final int MAX_TITLE_CHARACTERS = 255;
    static final int MAX_EXTERNAL_ID_CHARACTERS = 255;
    static final String FALLBACK_TITLE = "Imported chat";

    private final AgentConversationRepository conversations;
    private final AgentConversationMessageRepository messages;
    private final ConversationAttachmentService attachments;
    private final TransactionTemplate transaction;
    private final ObjectMapper mapper;
    private final ConversationEventService events;

    @Override
    public ImportConversationsResponse importConversations(UUID userId, ImportConversationsRequest request) {
        List<ImportResult> results = request.conversations().stream()
                .map(node -> importOne(userId, request.source(), node))
                .toList();

        // one event for the whole request: only the chat list changed
        if (results.stream().anyMatch(result -> result.status() == ImportResult.Status.IMPORTED)) {
            events.changed(userId, null);
        }
        return new ImportConversationsResponse(results);
    }

    private ImportResult importOne(UUID userId, String source, JsonNode node) {
        String externalId = node == null ? null : node.path("externalId").asText(null);
        try {
            if (externalId == null || externalId.isBlank() || externalId.length() > MAX_EXTERNAL_ID_CHARACTERS) {
                return ImportResult.failed(externalId, "invalid_external_id");
            }
            Chat chat = read(mapper.treeToValue(node, ImportedConversation.class));
            return transaction.execute(status -> save(userId, source, externalId, chat));
        } catch (Rejected e) {
            return ImportResult.failed(externalId, e.getMessage());
        } catch (JsonProcessingException e) {
            return ImportResult.failed(externalId, "invalid_conversation");
        } catch (RuntimeException e) {
            // the class only: the message of a database error can quote what the user wrote
            log.warn("Could not import a conversation: {}", e.getClass().getName());
            return ImportResult.failed(externalId, "save_failed");
        }
    }

    private ImportResult save(UUID userId, String source, String externalId, Chat chat) {
        if (chat.messages().isEmpty()) {
            return conversations.findImportedId(userId, source, externalId)
                    .map(id -> ImportResult.skipped(externalId, id, "already_imported"))
                    .orElseGet(() -> ImportResult.skipped(externalId, null, "empty"));
        }
        UUID id = UUID.randomUUID();
        if (conversations.insertImported(
                id, userId, chat.title(), chat.createdAt(), chat.updatedAt(), source, externalId) == 0) {
            return ImportResult.skipped(
                    externalId, conversations.findImportedId(userId, source, externalId).orElseThrow(),
                    "already_imported");
        }
        for (Line line : chat.messages()) {
            UUID messageId = UUID.randomUUID();
            messages.insertImported(messageId, id, line.role().name(), line.content(), line.createdAt());
            try {
                // the same checks as for a sent message; a refusal rolls the whole conversation back
                attachments.link(userId, messageId, line.attachmentIds());
            } catch (ApiException e) {
                throw new Rejected("invalid_attachment");
            }
        }
        return ImportResult.imported(externalId, id);
    }

    /** A conversation as it will be saved. */
    private record Chat(String title, Instant createdAt, Instant updatedAt, List<Line> messages) {
    }

    private record Line(MessageRole role, String content, Instant createdAt, List<UUID> attachmentIds) {
    }

    /** Why a conversation cannot be imported; the message is the {@code reason} of its result. */
    private static final class Rejected extends RuntimeException {
        Rejected(String reason) {
            super(reason);
        }
    }

    private static Chat read(ImportedConversation sent) {
        Instant created = date(sent.createdAt());
        Instant previous = created != null ? created : Instant.now();
        Instant first = null;
        List<Line> lines = new ArrayList<>();
        for (ImportedConversation.Message message : sent.messages() == null
                ? List.<ImportedConversation.Message>of() : sent.messages()) {
            if (message == null) {
                throw new Rejected("invalid_message");
            }
            String content = clean(message.content());
            List<UUID> files = ids(message.attachmentIds());
            if (content.isBlank()) {
                if (files.isEmpty()) {
                    continue;
                }
                content = "";
            }
            if (lines.size() == MAX_MESSAGES) {
                throw new Rejected("too_many_messages");
            }
            if (content.length() > MAX_MESSAGE_CHARACTERS) {
                throw new Rejected("message_too_long");
            }
            Instant at = date(message.createdAt());
            previous = at != null ? at : previous;
            first = first != null ? first : previous;
            lines.add(new Line(role(message.role()), content, previous, files));
        }
        Instant createdAt = created != null ? created : first != null ? first : previous;
        Instant updatedAt = date(sent.updatedAt());
        return new Chat(title(sent.title()), createdAt, updatedAt != null ? updatedAt : previous, lines);
    }

    private static List<UUID> ids(List<String> sent) {
        if (sent == null) {
            return List.of();
        }
        try {
            return sent.stream().map(UUID::fromString).toList();
        } catch (IllegalArgumentException | NullPointerException e) {
            throw new Rejected("invalid_attachment");
        }
    }

    private static MessageRole role(String role) {
        return switch (role == null ? "" : role.toLowerCase(Locale.ROOT)) {
            case "user" -> MessageRole.USER;
            case "assistant" -> MessageRole.ASSISTANT;
            default -> throw new Rejected("invalid_role");
        };
    }

    /** Null when there is none. */
    private static Instant date(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return Instant.parse(value);
        } catch (DateTimeParseException e) {
            throw new Rejected("invalid_date");
        }
    }

    /** Postgres text cannot hold the NUL character. */
    private static String clean(String text) {
        return text == null ? "" : text.replace("\u0000", "");
    }

    private static String title(String sent) {
        String title = clean(sent).strip();
        if (title.isEmpty()) {
            return FALLBACK_TITLE;
        }
        // the column counts characters, not the two halves some of them have in Java
        return title.codePointCount(0, title.length()) <= MAX_TITLE_CHARACTERS
                ? title
                : title.substring(0, title.offsetByCodePoints(0, MAX_TITLE_CHARACTERS));
    }
}
