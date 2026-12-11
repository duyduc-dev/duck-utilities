package com.duckutils.core.controller;

import com.duckutils.agent.dto.ArtifactResponse;
import com.duckutils.agent.dto.ArtifactSummaryResponse;
import com.duckutils.agent.dto.CreateArtifactRequest;
import com.duckutils.agent.dto.SaveArtifactRequest;
import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.core.facade.ArtifactFacade;
import com.duckutils.core.service.AuthenticatedUser;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/artifacts")
@RequiredArgsConstructor
@Tag(name = "Artifacts", description = "Documents of the signed-in user, made by the assistant or by the user")
public class ArtifactController {

    private final ArtifactFacade artifactFacade;

    @GetMapping
    public ResponseDto<List<ArtifactSummaryResponse>> list(@AuthenticationPrincipal AuthenticatedUser user) {
        return ResponseDto.success(artifactFacade.list(user.getId()));
    }

    @PostMapping
    public ResponseDto<ArtifactResponse> create(
            @AuthenticationPrincipal AuthenticatedUser user,
            @Valid @RequestBody CreateArtifactRequest request) {
        return ResponseDto.success(artifactFacade.create(user.getId(), request));
    }

    @GetMapping("/{id}")
    public ResponseDto<ArtifactResponse> get(
            @AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        return ResponseDto.success(artifactFacade.get(user.getId(), id));
    }

    @PutMapping("/{id}")
    public ResponseDto<ArtifactResponse> save(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id,
            @Valid @RequestBody SaveArtifactRequest request) {
        return ResponseDto.success(artifactFacade.save(user.getId(), id, request));
    }
}
