package com.duckutils.core.controller;

import com.duckutils.agent.dto.ArtifactConversationResponse;
import com.duckutils.agent.dto.ArtifactResponse;
import com.duckutils.agent.dto.ArtifactSummaryResponse;
import com.duckutils.agent.dto.ArtifactVersionResponse;
import com.duckutils.agent.dto.CreateArtifactRequest;
import com.duckutils.agent.dto.PageSettings;
import com.duckutils.agent.dto.RestoreArtifactRequest;
import com.duckutils.agent.dto.SaveArtifactRequest;
import com.duckutils.agent.dto.UpdateArtifactRequest;
import com.duckutils.agent.enums.ArtifactType;
import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.core.facade.ArtifactFacade;
import com.duckutils.core.service.AuthenticatedUser;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Locale;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/artifacts")
@RequiredArgsConstructor
@Tag(name = "Artifacts", description = "Documents of the signed-in user, made by the assistant or by the user")
public class ArtifactController {

    private final ArtifactFacade artifactFacade;

    /** The library. {@code type} is accepted in any case ("doc" or "DOC"), as the clients write it. */
    @GetMapping
    public ResponseDto<List<ArtifactSummaryResponse>> list(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestParam(required = false) String query,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) Boolean pinned) {
        ArtifactType artifactType = null;
        if (type != null && !type.isBlank()) {
            try {
                artifactType = ArtifactType.valueOf(type.strip().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException e) {
                throw new ApiException(ResponseStatus.BAD_REQUEST, "type: unknown type " + type);
            }
        }
        return ResponseDto.success(artifactFacade.list(user.getId(), query, artifactType, pinned));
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

    @PatchMapping("/{id}")
    public ResponseDto<ArtifactSummaryResponse> update(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id,
            @Valid @RequestBody UpdateArtifactRequest request) {
        return ResponseDto.success(artifactFacade.update(user.getId(), id, request));
    }

    /** How the document is laid out on the page; all the settings are sent each time. */
    @PutMapping("/{id}/page-settings")
    public ResponseDto<ArtifactResponse> updatePageSettings(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id,
            @Valid @RequestBody PageSettings settings) {
        return ResponseDto.success(artifactFacade.updatePageSettings(user.getId(), id, settings));
    }

    /** The kept versions, newest first: who wrote each, and for the assistant's, the chat it came from. */
    @GetMapping("/{id}/versions")
    public ResponseDto<List<ArtifactVersionResponse>> versions(
            @AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        return ResponseDto.success(artifactFacade.history(user.getId(), id));
    }

    @PostMapping("/{id}/restore")
    public ResponseDto<ArtifactResponse> restore(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id,
            @Valid @RequestBody RestoreArtifactRequest request) {
        return ResponseDto.success(artifactFacade.restore(user.getId(), id, request));
    }

    @DeleteMapping("/{id}")
    public ResponseDto<Void> delete(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        artifactFacade.delete(user.getId(), id);
        return ResponseDto.success(null);
    }

    /** The conversations that use the artifact: "Used in 3 chats". */
    @GetMapping("/{id}/conversations")
    public ResponseDto<List<ArtifactConversationResponse>> conversations(
            @AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        return ResponseDto.success(artifactFacade.conversationsOf(user.getId(), id));
    }
}
