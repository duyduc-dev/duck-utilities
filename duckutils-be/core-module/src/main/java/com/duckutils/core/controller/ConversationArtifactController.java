package com.duckutils.core.controller;

import com.duckutils.agent.dto.ArtifactSummaryResponse;
import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.core.facade.ArtifactFacade;
import com.duckutils.core.service.AuthenticatedUser;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/conversations/{id}/artifacts")
@RequiredArgsConstructor
@Tag(name = "Conversation artifacts", description = "The documents a conversation may read and edit")
public class ConversationArtifactController {

    private final ArtifactFacade artifactFacade;

    /** "In this chat": the artifacts linked to the conversation, newest change first. */
    @GetMapping
    public ResponseDto<List<ArtifactSummaryResponse>> list(
            @AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        return ResponseDto.success(artifactFacade.ofConversation(user.getId(), id));
    }
}
