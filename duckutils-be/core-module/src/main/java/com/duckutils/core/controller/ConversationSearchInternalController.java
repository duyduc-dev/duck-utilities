package com.duckutils.core.controller;

import com.duckutils.agent.dto.ConversationSearchResult;
import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.core.facade.ConversationSearchFacade;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/**
 * Called by the agent with the internal API key and {@code X-Run-Id}, as {@link ArtifactInternalController}: the
 * user comes from the reply being written, never from the agent.
 */
@RestController
@RequestMapping("/api/v1/internal/conversations")
@RequiredArgsConstructor
@Tag(name = "Agent chat search", description = "Called by the agent service with the internal API key")
public class ConversationSearchInternalController {

    private final ConversationSearchFacade searchFacade;

    @GetMapping("/search")
    public ResponseDto<List<ConversationSearchResult>> search(
            @RequestHeader(value = ArtifactInternalController.RUN_HEADER, required = false) UUID runId,
            @RequestParam(name = "q", required = false) String query,
            @RequestParam(required = false) Integer limit) {
        if (runId == null) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, ArtifactInternalController.RUN_HEADER + ": is required");
        }
        return ResponseDto.success(searchFacade.searchForRun(runId, query, limit));
    }
}
