package com.duckutils.core.facade.impl;

import com.duckutils.agent.dto.AttachmentDownload;
import com.duckutils.agent.dto.AttachmentResponse;
import com.duckutils.agent.dto.BrowserResultRequest;
import com.duckutils.agent.dto.ClientToolResultRequest;
import com.duckutils.agent.dto.ConversationMessageResponse;
import com.duckutils.agent.dto.ConversationPageResponse;
import com.duckutils.agent.dto.ConversationResponse;
import com.duckutils.agent.dto.ImportConversationsRequest;
import com.duckutils.agent.dto.ImportConversationsResponse;
import com.duckutils.agent.dto.MemoryChange;
import com.duckutils.agent.services.ConversationImportService;
import com.duckutils.agent.dto.MessagePageResponse;
import com.duckutils.agent.dto.ConversationSummaryResponse;
import com.duckutils.agent.dto.ModelResponse;
import com.duckutils.agent.dto.PreparedReply;
import com.duckutils.agent.dto.RegenerateRequest;
import com.duckutils.agent.dto.ReplyEventSink;
import com.duckutils.agent.dto.SendMessageRequest;
import com.duckutils.agent.services.ConversationAttachmentService;
import com.duckutils.agent.services.ConversationReplyService;
import com.duckutils.agent.services.ConversationService;
import com.duckutils.agent.services.MemoryService;
import com.duckutils.core.facade.ConversationFacade;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ConversationFacadeImpl implements ConversationFacade {

    /** A command line reply waits for the user to approve its tools. */
    private static final long COMMAND_LINE_STREAM_TIMEOUT_MS = Duration.ofMinutes(60).toMillis();

    private final ConversationService conversationService;
    private final ConversationImportService importService;
    private final ConversationReplyService replyService;
    private final ConversationAttachmentService attachmentService;
    private final MemoryService memoryService;

    /** How long a browser keeps its stream; the reply goes on without it. */
    @Value("${app.sse.timeout:15m}")
    private Duration streamTimeout;

    @Override
    public List<ModelResponse> listModels(UUID userId) {
        return conversationService.listModels(userId);
    }

    @Override
    public List<ConversationSummaryResponse> listConversations(UUID userId, String query) {
        return conversationService.list(userId, query);
    }

    @Override
    public ConversationPageResponse pageConversations(UUID userId, String query, String cursor, Integer limit) {
        return conversationService.page(userId, query, cursor, limit);
    }

    @Override
    public ConversationSummaryResponse createConversation(UUID userId) {
        return conversationService.create(userId);
    }

    @Override
    public ConversationResponse getConversation(UUID userId, UUID id, Integer limit) {
        ConversationResponse conversation = conversationService.get(userId, id, limit);
        return new ConversationResponse(conversation.id(), conversation.title(),
                withSuggestions(userId, conversation.messages()), conversation.hasMoreMessages());
    }

    @Override
    public MessagePageResponse olderMessages(
            UUID userId, UUID id, UUID before, Integer limit) {
        MessagePageResponse page = conversationService.messagesBefore(userId, id, before, limit);
        return new MessagePageResponse(withSuggestions(userId, page.items()), page.hasMore());
    }

    @Override
    public ImportConversationsResponse importConversations(UUID userId, ImportConversationsRequest request) {
        return importService.importConversations(userId, request);
    }

    @Override
    public ConversationSummaryResponse renameConversation(UUID userId, UUID id, String title) {
        return conversationService.rename(userId, id, title);
    }

    @Override
    public void deleteConversation(UUID userId, UUID id) {
        conversationService.delete(userId, id);
    }

    @Override
    public SseEmitter sendMessage(
            UUID userId, UUID conversationId, SendMessageRequest request) {
        // Errors here (not found, a reply already running) are plain HTTP errors, before any stream
        PreparedReply reply = replyService.prepare(
                userId, conversationId, request.content(), request.modelId(), request.attachmentIds(),
                request.artifactContext(), request.clientTools(),
                Boolean.TRUE.equals(request.browserConnected()));
        return stream(reply);
    }

    @Override
    public SseEmitter regenerate(UUID userId, UUID conversationId, UUID messageId, RegenerateRequest request) {
        return stream(replyService.prepareRegeneration(
                userId, conversationId, messageId,
                request == null ? null : request.modelId(),
                request != null && Boolean.TRUE.equals(request.browserConnected())));
    }

    private SseEmitter stream(PreparedReply reply) {
        boolean isCommandLine = !reply.request().clientTools().isEmpty();
        SseEmitter emitter = new SseEmitter(isCommandLine ? COMMAND_LINE_STREAM_TIMEOUT_MS : streamTimeout.toMillis());
        // the stream just ends; without this a timeout is an error, answered with an error body
        emitter.onTimeout(emitter::complete);
        replyService.start(reply, new ReplyEventSink() {
            @Override
            public void send(String event, Object data) throws IOException {
                emitter.send(SseEmitter.event().name(event).data(data, MediaType.APPLICATION_JSON));
            }

            @Override
            public void keepalive() throws IOException {
                emitter.send(SseEmitter.event().comment("keepalive"));
            }

            @Override
            public void complete() {
                emitter.complete();
            }
        });
        return emitter;
    }

    @Override
    public void submitToolResult(
            UUID userId,
            UUID conversationId,
            UUID messageId,
            ClientToolResultRequest result
    ) {
        replyService.submitToolResult(userId, conversationId, messageId, result);
    }

    @Override
    public void submitBrowserResult(
            UUID userId,
            UUID conversationId,
            UUID messageId,
            BrowserResultRequest result
    ) {
        replyService.submitBrowserResult(userId, conversationId, messageId, result);
    }

    @Override
    public AttachmentResponse uploadAttachment(UUID userId, MultipartFile file) throws IOException {
        return attachmentService.upload(userId, file);
    }

    @Override
    public AttachmentDownload downloadAttachment(UUID userId, UUID id) throws IOException {
        return attachmentService.download(userId, id);
    }

    @Override
    public void deleteAttachment(UUID userId, UUID id) {
        attachmentService.deleteUnsent(userId, id);
    }

    private List<ConversationMessageResponse> withSuggestions(
            UUID userId, List<ConversationMessageResponse> messages) {
        if (messages.isEmpty()) {
            return messages;
        }
        Map<UUID, List<MemoryChange>> waiting = memoryService.suggestionsOfMessages(
                userId, messages.stream().map(ConversationMessageResponse::id).toList());
        return messages.stream()
                .map(message -> waiting.containsKey(message.id())
                        ? message.withMemorySuggestions(waiting.get(message.id())) : message)
                .toList();
    }
}
