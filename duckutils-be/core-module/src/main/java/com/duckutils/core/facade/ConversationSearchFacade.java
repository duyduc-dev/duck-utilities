package com.duckutils.core.facade;

import com.duckutils.agent.dto.ConversationSearchResult;

import java.util.List;
import java.util.UUID;

public interface ConversationSearchFacade {

    List<ConversationSearchResult> searchForRun(UUID runId, String query, Integer limit);
}
