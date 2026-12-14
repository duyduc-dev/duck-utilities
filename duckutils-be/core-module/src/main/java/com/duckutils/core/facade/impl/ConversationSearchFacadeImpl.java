package com.duckutils.core.facade.impl;

import com.duckutils.agent.dto.ConversationSearchResult;
import com.duckutils.agent.services.ConversationSearchService;
import com.duckutils.core.facade.ConversationSearchFacade;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ConversationSearchFacadeImpl implements ConversationSearchFacade {

    private final ConversationSearchService searchService;

    @Override
    public List<ConversationSearchResult> searchForRun(UUID runId, String query, Integer limit) {
        return searchService.searchForRun(runId, query, limit);
    }
}
