package com.duckutils.core.controller;

import com.duckutils.agent.dto.ConversationResponse;
import com.duckutils.agent.dto.ConversationSummaryResponse;
import com.duckutils.agent.dto.ModelResponse;
import com.duckutils.agent.dto.SendMessageRequest;
import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.core.facade.ConversationFacade;
import com.duckutils.core.service.AuthenticatedUser;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
@Tag(name = "Conversations", description = "Chat conversations of the signed-in user")
public class ConversationController {

    private final ConversationFacade conversationFacade;

    @GetMapping("/models")
    public ResponseDto<List<ModelResponse>> models(@AuthenticationPrincipal AuthenticatedUser user) {
        return ResponseDto.success(conversationFacade.listModels(user.getId()));
    }

    @GetMapping("/conversations")
    public ResponseDto<List<ConversationSummaryResponse>> list(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestParam(required = false) String query) {
        return ResponseDto.success(conversationFacade.listConversations(user.getId(), query));
    }

    @PostMapping("/conversations")
    public ResponseDto<ConversationSummaryResponse> create(@AuthenticationPrincipal AuthenticatedUser user) {
        return ResponseDto.success(conversationFacade.createConversation(user.getId()));
    }

    @GetMapping("/conversations/{id}")
    public ResponseDto<ConversationResponse> get(
            @AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        return ResponseDto.success(conversationFacade.getConversation(user.getId(), id));
    }

    @PatchMapping("/conversations/{id}")
    public ResponseDto<ConversationSummaryResponse> rename(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id,
            @Valid @RequestBody RenameConversationRequest request) {
        return ResponseDto.success(conversationFacade.renameConversation(user.getId(), id, request.title()));
    }

    public record RenameConversationRequest(@NotBlank @Size(max = 255) String title) {
    }

    @DeleteMapping("/conversations/{id}")
    public ResponseDto<Void> delete(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        conversationFacade.deleteConversation(user.getId(), id);
        return ResponseDto.success(null);
    }

    /** Saves the message and streams the reply: message_started, delta*, completed, title, or error. */
    @PostMapping(value = "/conversations/{id}/messages", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter send(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id,
            @Valid @RequestBody SendMessageRequest request) {
        return conversationFacade.sendMessage(user.getId(), id, request);
    }
}
