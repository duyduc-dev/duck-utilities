package com.duckutils.agent.services;

import com.duckutils.agent.dto.ConversationPageResponse;
import com.duckutils.agent.dto.ConversationResponse;
import com.duckutils.agent.dto.ConversationSummaryResponse;
import com.duckutils.agent.dto.MessagePageResponse;
import com.duckutils.agent.dto.ModelResponse;

import java.util.List;
import java.util.UUID;

/** The conversations of a user. Every call is scoped to the user; another user's id is "not found". */
public interface ConversationService {

    ConversationSummaryResponse create(UUID userId);

    /** Newest first; {@code query}, when not blank, keeps the titles that contain it. */
    List<ConversationSummaryResponse> list(UUID userId, String query);

    /**
     * As {@code list}, {@code limit} of them at a time (1 to 100), 30 when null. {@code cursor} is the
     * {@code nextCursor} of the page before, or null for the first one.
     */
    ConversationPageResponse page(UUID userId, String query, String cursor, Integer limit);

    /** With its newest {@code limit} messages (1 to 100), or with all of them when {@code limit} is null. */
    ConversationResponse get(UUID userId, UUID id, Integer limit);

    /**
     * The messages just older than the message {@code before}: {@code limit} of them (1 to 100), 30 when null.
     * "Not found" when that message is not in the conversation.
     */
    MessagePageResponse messagesBefore(UUID userId, UUID id, UUID before, Integer limit);

    /** Any user's conversation, for an admin. Callers must check the admin role and audit the read. */
    ConversationResponse getForAdmin(UUID id);

    ConversationSummaryResponse rename(UUID userId, UUID id, String title);

    void delete(UUID userId, UUID id);

    List<ModelResponse> listModels(UUID userId);
}
