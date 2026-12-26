package com.duckutils.core.controller;

import com.duckutils.agent.dto.AttachmentResponse;
import com.duckutils.agent.dto.BrowserResultRequest;
import com.duckutils.agent.dto.ClientToolResultRequest;
import com.duckutils.agent.dto.ConversationPageResponse;
import com.duckutils.agent.dto.ConversationResponse;
import com.duckutils.agent.dto.ImportConversationsRequest;
import com.duckutils.agent.dto.ImportConversationsResponse;
import com.duckutils.agent.dto.MessagePageResponse;
import com.duckutils.agent.dto.ConversationSummaryResponse;
import com.duckutils.agent.dto.ModelResponse;
import com.duckutils.agent.dto.RegenerateRequest;
import com.duckutils.agent.dto.SendMessageRequest;
import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.core.facade.ConversationFacade;
import com.duckutils.core.service.AuthenticatedUser;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import com.duckutils.agent.enums.AttachmentKind;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
@Tag(name = "Conversations", description = "Chat conversations of the signed-in user")
public class ConversationController {

    private static final Set<String> INLINE_IMAGE_TYPES = Set.of("image/png", "image/jpeg", "image/gif", "image/webp");
    private static final String DOWNLOAD_POLICY =
            "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:";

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

    /** The chat list in parts, for loading while scrolling; {@code cursor} is the last {@code nextCursor}. */
    @GetMapping("/conversations/page")
    public ResponseDto<ConversationPageResponse> page(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestParam(required = false) String query,
            @RequestParam(required = false) String cursor,
            @RequestParam(required = false) Integer limit) {
        return ResponseDto.success(conversationFacade.pageConversations(user.getId(), query, cursor, limit));
    }

    @PostMapping("/conversations")
    public ResponseDto<ConversationSummaryResponse> create(@AuthenticationPrincipal AuthenticatedUser user) {
        return ResponseDto.success(conversationFacade.createConversation(user.getId()));
    }

    /** Saves chats exported from another assistant; {@code ImportSizeFilter} limits the size of the request. */
    @PostMapping("/conversations/import")
    public ResponseDto<ImportConversationsResponse> importConversations(
            @AuthenticationPrincipal AuthenticatedUser user,
            @Valid @RequestBody ImportConversationsRequest request) {
        return ResponseDto.success(conversationFacade.importConversations(user.getId(), request));
    }

    @GetMapping("/conversations/{id}")
    public ResponseDto<ConversationResponse> get(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id,
            @RequestParam(required = false) Integer limit) {
        return ResponseDto.success(
                conversationFacade.getConversation(user.getId(), id, limit));
    }

    /** The messages just older than {@code before}, for scrolling back. */
    @GetMapping("/conversations/{id}/messages")
    public ResponseDto<MessagePageResponse> olderMessages(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id,
            @RequestParam UUID before,
            @RequestParam(required = false) Integer limit) {
        return ResponseDto.success(
                conversationFacade.olderMessages(user.getId(), id, before, limit));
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

    /** Saves the message and streams the reply: message_started, delta*, revised (replaces the text so far), completed, title, or error. */
    @PostMapping(value = "/conversations/{id}/messages", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter send(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id,
            @Valid @RequestBody SendMessageRequest request) {
        return conversationFacade.sendMessage(user.getId(), id, request);
    }

    /** Writes the last reply again in its place; the same events as sending. */
    @PostMapping(value = "/conversations/{id}/messages/{messageId}/regenerate",
            produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter regenerate(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id,
            @PathVariable UUID messageId,
            @Valid @RequestBody(required = false) RegenerateRequest request) {
        return conversationFacade.regenerate(user.getId(), id, messageId, request);
    }

    /** A command line client gives the result of a {@code client_tool_call} of the reply {@code messageId}. */
    @PostMapping("/conversations/{id}/messages/{messageId}/tool-results")
    public ResponseDto<Void> submitToolResult(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id,
            @PathVariable UUID messageId,
            @Valid @RequestBody ClientToolResultRequest request) {
        conversationFacade.submitToolResult(user.getId(), id, messageId, request);
        return ResponseDto.success(null);
    }

    /** The Duck extension gives the result of a {@code browser_request} of the reply {@code messageId}. */
    @PostMapping("/conversations/{id}/messages/{messageId}/browser-result")
    public ResponseDto<Void> submitBrowserResult(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id,
            @PathVariable UUID messageId,
            @Valid @RequestBody BrowserResultRequest request) {
        conversationFacade.submitBrowserResult(user.getId(), id, messageId, request);
        return ResponseDto.success(null);
    }

    /** Uploads one file (multipart field "file") to attach to a later message. */
    @PostMapping(value = "/conversation-attachments", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseDto<AttachmentResponse> uploadAttachment(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestPart("file") MultipartFile file) throws IOException {
        return ResponseDto.success(conversationFacade.uploadAttachment(user.getId(), file));
    }

    /**
     * The file itself. Only a png, jpeg, gif or webp picture is shown inline; every other file, an SVG above all, is
     * a download. An SVG shown from our own origin could run scripts, so every file also gets a sandbox policy
     * that allows none, and nosniff so the browser keeps the type we name.
     */
    @GetMapping("/conversation-attachments/{id}")
    public ResponseEntity<byte[]> downloadAttachment(
            @AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) throws IOException {
        var file = conversationFacade.downloadAttachment(user.getId(), id);

        boolean isShownInline = file.kind() == AttachmentKind.IMAGE && INLINE_IMAGE_TYPES.contains(file.contentType());
        ContentDisposition disposition = (isShownInline ? ContentDisposition.inline() : ContentDisposition.attachment())
                .filename(file.fileName(), StandardCharsets.UTF_8)
                .build();
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(file.contentType()))
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .header("X-Content-Type-Options", "nosniff")
                .header("Content-Security-Policy", DOWNLOAD_POLICY)
                .contentLength(file.content().length)
                .body(file.content());
    }

    /** Removes an attachment that is not sent yet. */
    @DeleteMapping("/conversation-attachments/{id}")
    public ResponseDto<Void> deleteAttachment(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        conversationFacade.deleteAttachment(user.getId(), id);
        return ResponseDto.success(null);
    }
}
