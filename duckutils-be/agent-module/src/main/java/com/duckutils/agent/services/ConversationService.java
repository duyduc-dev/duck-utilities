package com.duckutils.agent.services;

import com.duckutils.agent.dto.ConversationResponse;
import com.duckutils.agent.dto.ConversationSummaryResponse;
import com.duckutils.agent.dto.ModelResponse;

import java.util.List;
import java.util.UUID;

/** The conversations of a user. Every call is scoped to the user; another user's id is "not found". */
public interface ConversationService {

    ConversationSummaryResponse create(UUID userId);

    /** Newest first; {@code query}, when not blank, keeps the titles that contain it. */
    List<ConversationSummaryResponse> list(UUID userId, String query);

    ConversationResponse get(UUID userId, UUID id);

    /** Any user's conversation, for an admin. Callers must check the admin role and audit the read. */
    ConversationResponse getForAdmin(UUID id);

    ConversationSummaryResponse rename(UUID userId, UUID id, String title);

    void delete(UUID userId, UUID id);

    List<ModelResponse> listModels(UUID userId);
}
