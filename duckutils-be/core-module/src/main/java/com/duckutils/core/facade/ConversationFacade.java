package com.duckutils.core.facade;

import com.duckutils.agent.dto.ImportConversationsRequest;
import com.duckutils.agent.dto.ImportConversationsResponse;
import com.duckutils.agent.dto.AttachmentDownload;
import com.duckutils.agent.dto.AttachmentResponse;
import com.duckutils.agent.dto.BrowserResultRequest;
import com.duckutils.agent.dto.ClientToolResultRequest;
import com.duckutils.agent.dto.ConversationPageResponse;
import com.duckutils.agent.dto.ConversationResponse;
import com.duckutils.agent.dto.MessagePageResponse;
import com.duckutils.agent.dto.ConversationSummaryResponse;
import com.duckutils.agent.dto.ModelResponse;
import com.duckutils.agent.dto.RegenerateRequest;
import com.duckutils.agent.dto.SendMessageRequest;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

public interface ConversationFacade {

    List<ModelResponse> listModels(UUID userId);

    List<ConversationSummaryResponse> listConversations(UUID userId, String query);

    ConversationPageResponse pageConversations(UUID userId, String query, String cursor, Integer limit);

    ConversationSummaryResponse createConversation(UUID userId);

    ConversationResponse getConversation(UUID userId, UUID id, Integer limit);

    MessagePageResponse olderMessages(UUID userId, UUID id, UUID before, Integer limit);

    ConversationSummaryResponse renameConversation(UUID userId, UUID id, String title);

    void deleteConversation(UUID userId, UUID id);

    /** Saves the message, then streams the reply as server-sent events. */
    SseEmitter sendMessage(UUID userId, UUID conversationId, SendMessageRequest request);

    /** Writes the last reply again, streamed like {@link #sendMessage}; {@code request} may be null. */
    SseEmitter regenerate(UUID userId, UUID conversationId, UUID messageId, RegenerateRequest request);

    /** The result of a tool that a command line client ran for the running reply {@code messageId}. */
    void submitToolResult(
            UUID userId,
            UUID conversationId,
            UUID messageId,
            ClientToolResultRequest result
    );

    /** The result of a browser action that the Duck extension ran for the running reply {@code messageId}. */
    void submitBrowserResult(
            UUID userId,
            UUID conversationId,
            UUID messageId,
            BrowserResultRequest result
    );

    AttachmentResponse uploadAttachment(UUID userId, MultipartFile file) throws IOException;

    AttachmentDownload downloadAttachment(UUID userId, UUID id) throws IOException;

    void deleteAttachment(UUID userId, UUID id);

    ImportConversationsResponse importConversations(UUID userId, ImportConversationsRequest request);
}
