package com.duckutils.agent.services;

import com.duckutils.agent.dto.ImportConversationsRequest;
import com.duckutils.agent.dto.ImportConversationsResponse;

import java.util.UUID;

public interface ConversationImportService {

    /** Saves each conversation as one of the user's, in a transaction of its own. Never calls the agent. */
    ImportConversationsResponse importConversations(UUID userId, ImportConversationsRequest request);
}
