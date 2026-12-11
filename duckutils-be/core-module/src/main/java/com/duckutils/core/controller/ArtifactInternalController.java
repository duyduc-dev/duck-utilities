package com.duckutils.core.controller;

import com.duckutils.agent.dto.ArtifactResponse;
import com.duckutils.agent.dto.CreateArtifactRequest;
import com.duckutils.agent.dto.UpdateArtifactForRunRequest;
import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.core.facade.ArtifactFacade;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/**
 * Called by the agent with the internal API key. Each call carries {@code X-Run-Id}, the reply the agent is
 * writing: the user comes from that reply's conversation, never from the agent, and the call only works while the
 * reply is being written.
 */
@RestController
@RequestMapping("/api/v1/internal/artifacts")
@RequiredArgsConstructor
@Tag(name = "Agent artifacts", description = "Called by the agent service with the internal API key")
public class ArtifactInternalController {

    static final String RUN_HEADER = "X-Run-Id";

    private final ArtifactFacade artifactFacade;

    @PostMapping
    public ResponseDto<ArtifactResponse> create(
            @RequestHeader(value = RUN_HEADER, required = false) UUID runId,
            @Valid @RequestBody CreateArtifactRequest request) {
        return ResponseDto.success(artifactFacade.createForRun(required(runId), request));
    }

    @GetMapping("/{id}")
    public ResponseDto<ArtifactResponse> get(
            @RequestHeader(value = RUN_HEADER, required = false) UUID runId, @PathVariable UUID id) {
        return ResponseDto.success(artifactFacade.getForRun(required(runId), id));
    }

    @PutMapping("/{id}")
    public ResponseDto<ArtifactResponse> update(
            @RequestHeader(value = RUN_HEADER, required = false) UUID runId,
            @PathVariable UUID id,
            @Valid @RequestBody UpdateArtifactForRunRequest request) {
        return ResponseDto.success(artifactFacade.updateForRun(required(runId), id, request));
    }

    /** Checked here: the shared exception handler has no answer for a missing header, which would be a 500. */
    private static UUID required(UUID runId) {
        if (runId == null) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, RUN_HEADER + ": is required");
        }
        return runId;
    }
}
