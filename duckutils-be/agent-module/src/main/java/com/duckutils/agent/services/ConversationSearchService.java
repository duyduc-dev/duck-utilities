package com.duckutils.agent.services;

import com.duckutils.agent.dto.ConversationSearchResult;

import java.util.List;
import java.util.UUID;

/** The agent's search of past chats, for the user whose reply it is writing. */
public interface ConversationSearchService {

    /**
     * The other conversations of the run's owner that hold words of {@code query}, best first.
     *
     * @throws com.duckutils.common.exceptions.ForbiddenException when the run is not writing a reply, or its user
     *                                                            does not let past chats be searched
     */
    List<ConversationSearchResult> searchForRun(UUID runId, String query, Integer limit);
}
