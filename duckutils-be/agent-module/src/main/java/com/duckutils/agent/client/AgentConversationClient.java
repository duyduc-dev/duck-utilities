package com.duckutils.agent.client;

import com.duckutils.agent.dto.AgentAttachment;
import com.duckutils.agent.dto.AgentChatMessage;
import com.duckutils.agent.dto.AgentMemory;
import com.duckutils.agent.dto.AgentReplyRequest;
import com.duckutils.agent.dto.MemoryDocument;
import com.duckutils.agent.dto.MemoryEditResult;
import com.duckutils.agent.dto.BrowserResultRequest;
import com.duckutils.agent.dto.ClientToolResultRequest;
import com.duckutils.agent.dto.ModelResponse;
import com.duckutils.agent.dto.ReplyArtifact;
import com.duckutils.agent.dto.ReplyArtifacts;
import com.duckutils.agent.dto.ReplyEventSink;
import com.duckutils.agent.exception.AgentCallException;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientResponseException;

import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BiConsumer;
import java.util.function.Consumer;

/**
 * The agent service's conversation endpoints: models, a streamed reply and a title. The agent keeps
 * no message text; the history comes with every reply request.
 */
@Component
@Slf4j
public class AgentConversationClient implements ConversationAgent {

    private static final String USER_HEADER = "X-User-Id";
    private static final Duration SHORT_TIMEOUT = Duration.ofSeconds(30);
    /** Slice 1 sends the start of the first message only; a title needs no more. */
    private static final int TITLE_SOURCE_LIMIT = 4000;
    /** An import can make the model write many documents. */
    private static final Duration MEMORY_EDIT_TIMEOUT = Duration.ofMinutes(5);

    private static final ParameterizedTypeReference<ServerSentEvent<String>> SSE =
            new ParameterizedTypeReference<>() {
            };

    private final WebClient agentWebClient;
    private final ObjectMapper json;

    public AgentConversationClient(WebClient agentWebClient, ObjectMapper json) {
        this.agentWebClient = agentWebClient;
        this.json = json;
    }

    @Override
    public List<ModelResponse> listModels(UUID userId) {
        try {
            JsonNode body = agentWebClient.get()
                    .uri(uri -> uri.path("/chat/models").queryParam("user_id", userId.toString()).build())
                    .header(USER_HEADER, userId.toString())
                    .retrieve()
                    .bodyToMono(JsonNode.class)
                    .block(SHORT_TIMEOUT);
            return toModels(body);
        } catch (RuntimeException e) {
            throw failure("Could not read the models of the agent service", e);
        }
    }

    /** Keeps the agent's order; the default model is flagged and its note says so. */
    static List<ModelResponse> toModels(JsonNode body) {
        if (body == null) {
            return List.of();
        }
        String defaultId = text(body, "default_id");
        List<ModelResponse> models = new ArrayList<>();
        for (JsonNode model : body.path("models")) {
            String id = text(model, "id");
            if (id.isEmpty()) {
                continue;
            }
            boolean isDefault = model.path("is_default").asBoolean(false) || id.equals(defaultId);
            String name = text(model, "display_name");
            if (name.isEmpty()) {
                name = text(model, "name");
            }
            String provider = text(model, "provider");
            String description = text(model, "description");
            String detail = description.isEmpty() ? provider : description;
            String note = isDefault ? ("Default" + (detail.isEmpty() ? "" : " · " + detail)) : detail;
            models.add(new ModelResponse(id, name.isEmpty() ? id : name, note, isDefault, provider));
        }
        return models;
    }

    @Override
    public void streamReply(
            AgentReplyRequest request,
            Consumer<String> onDelta,
            BiConsumer<String, Map<String, Object>> onToolEvent
    ) {
        AtomicBoolean completed = new AtomicBoolean();
        try {
            agentWebClient.post()
                    .uri("/chat/conversations/stream")
                    .header(USER_HEADER, request.userId().toString())
                    .accept(MediaType.TEXT_EVENT_STREAM)
                    .bodyValue(replyBody(request))
                    .retrieve()
                    .bodyToFlux(SSE)
                    // An exception here cancels the call, which makes the agent cancel the LLM run
                    .doOnNext(event -> handle(event, request.clientTools(), onDelta, onToolEvent, completed))
                    .blockLast();
        } catch (AgentCallException e) {
            throw e;
        } catch (RuntimeException e) {
            throw failure("The agent service could not answer", e);
        }
        if (!completed.get()) {
            throw new AgentCallException("The agent's reply ended without completing", false, null);
        }
    }

    @Override
    public void submitToolResult(UUID userId, UUID runId, ClientToolResultRequest result) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("callId", result.callId());
        body.put("status", result.status());
        body.put("content", result.content());

        try {
            agentWebClient.post()
                    .uri("/chat/conversations/{runId}/tool-results", runId)
                    .header(USER_HEADER, userId.toString())
                    .bodyValue(body)
                    .retrieve()
                    .toBodilessEntity()
                    .block(SHORT_TIMEOUT);
        } catch (WebClientResponseException e) {
            // the status only: the answer of the agent may quote the content
            log.warn("The agent refused a tool result of the reply {}: {}", runId, e.getStatusCode());
            throw switch (e.getStatusCode().value()) {
                case 404 -> new ResourceNotFoundException("Tool call not found");
                case 409 -> new ApiException(ResponseStatus.CONFLICT, "The tool call already has a result");
                case 422 -> new ApiException(ResponseStatus.BAD_REQUEST, "The tool result is not valid");
                default -> new ApiException(ResponseStatus.EXTERNAL_SERVICE_ERROR, "The agent service did not take the result");
            };
        } catch (RuntimeException e) {
            log.warn("A tool result of the reply {} was not sent: {}", runId, e.getMessage());
            throw new ApiException(ResponseStatus.EXTERNAL_SERVICE_ERROR, "The agent service did not take the result");
        }
    }

    @Override
    public void submitBrowserResult(UUID userId, UUID runId, BrowserResultRequest result) {
        Map<String, Object> body = browserResultBody(runId, result);

        try {
            agentWebClient.post()
                    .uri("/chat/browser-result")
                    .header(USER_HEADER, userId.toString())
                    .bodyValue(body)
                    .retrieve()
                    .toBodilessEntity()
                    .block(SHORT_TIMEOUT);
        } catch (WebClientResponseException e) {
            // the status only: the answer of the agent may quote the page
            log.warn("The agent refused a browser result of the reply {}: {}", runId, e.getStatusCode());
            throw switch (e.getStatusCode().value()) {
                case 404 -> new ResourceNotFoundException("Browser request not found");
                default -> new ApiException(ResponseStatus.EXTERNAL_SERVICE_ERROR, "The agent service did not take the result");
            };
        } catch (RuntimeException e) {
            log.warn("A browser result of the reply {} was not sent: {}", runId, e.getMessage());
            throw new ApiException(ResponseStatus.EXTERNAL_SERVICE_ERROR, "The agent service did not take the result");
        }
    }

    /** The agent takes a missing field as not set, so only what is set is sent. */
    static Map<String, Object> browserResultBody(UUID runId, BrowserResultRequest result) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("run_id", runId.toString());
        body.put("id", result.id());
        body.put("ok", result.ok());
        if (result.error() != null) {
            body.put("error", result.error());
        }
        if (result.tab() != null) {
            body.put("tab", result.tab());
        }
        if (result.image() != null) {
            body.put("image", result.image());
        }
        if (result.text() != null) {
            body.put("text", result.text());
        }
        if (result.elements() != null) {
            body.put("elements", result.elements());
        }
        if (result.tabs() != null) {
            body.put("tabs", result.tabs());
        }
        // the agent reads these under the names the extension gives them
        if (result.groupId() != null) {
            body.put("groupId", result.groupId());
        }
        if (result.groupTitle() != null) {
            body.put("groupTitle", result.groupTitle());
        }
        if (result.tabIds() != null) {
            body.put("tabIds", result.tabIds());
        }
        if (result.skipped() != null) {
            body.put("skipped", result.skipped());
        }

        return body;
    }

    private void handle(
            ServerSentEvent<String> event,
            List<String> clientTools,
            Consumer<String> onDelta,
            BiConsumer<String, Map<String, Object>> onToolEvent,
            AtomicBoolean completed
    ) {
        String name = event.event();
        if (name == null || event.data() == null) {
            // a keepalive comment: passed on, so a proxy does not cut a stream that is silent while tools run
            if (event.comment() != null) {
                onToolEvent.accept(ReplyEventSink.KEEPALIVE, Map.of());
            }
            return;
        }
        switch (name) {
            case "delta" -> {
                String text = text(parse(event.data()), "text");
                if (!text.isEmpty()) {
                    onDelta.accept(text);
                }
            }
            case "revised" -> {
                // an empty one is skipped, so a bad event cannot wipe the answer
                String text = text(parse(event.data()), "text");
                if (!text.isEmpty()) {
                    onToolEvent.accept(ReplyEventSink.REVISED, Map.of("text", text));
                }
            }
            case "tool_call", "browser_request", "tool_result", "tool_step", "file", "artifact", "question", "thinking", "usage", "memory" -> onToolEvent.accept(
                    name, json.convertValue(parse(event.data()), new TypeReference<Map<String, Object>>() {
                    }));
            case "title" -> {
                // a Claude model names the conversation; an unreadable or empty title is ignored, it never fails the reply
                String title = "";
                try {
                    title = text(parse(event.data()), "title").trim();
                } catch (AgentCallException e) {
                    log.warn("A title event of the agent was ignored: {}", e.getMessage());
                }
                if (!title.isEmpty()) {
                    onToolEvent.accept(ReplyEventSink.TITLE, Map.of("title", title));
                }
            }
            case "client_tool_call" -> {
                Map<String, Object> call = json.convertValue(
                        parse(event.data()), new TypeReference<Map<String, Object>>() {
                        });

                // the user's machine runs it, so only a tool the client offered is passed on
                if (!clientTools.contains(String.valueOf(call.get("tool")))) {
                    throw new AgentCallException("The agent asked for a tool the client did not offer", false, null);
                }
                onToolEvent.accept(name, call);
            }
            case "completed" -> completed.set(true);
            case "error" -> {
                String message = text(parse(event.data()), "message");
                throw new AgentCallException(
                        message.isEmpty() ? "The agent reported an error" : message, false, null);
            }
            default -> {
                // "started" and anything newer: nothing to do
            }
        }
    }

    private static Map<String, Object> attachmentBody(AgentAttachment attachment) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("id", attachment.id().toString());
        body.put("file_name", attachment.fileName());
        body.put("content_type", attachment.contentType());
        body.put("kind", attachment.kind().value());
        body.put("bucket", attachment.bucket());
        body.put("path", attachment.path());
        return body;
    }

    static Map<String, Object> replyBody(AgentReplyRequest request) {
        List<Map<String, Object>> messages = new ArrayList<>();
        for (AgentChatMessage message : request.messages()) {
            Map<String, Object> entry = new LinkedHashMap<>();
            entry.put("role", message.role().value());
            entry.put("content", message.content());
            if (!message.attachments().isEmpty()) { // only user messages that have some
                entry.put("attachments", message.attachments().stream().map(AgentConversationClient::attachmentBody).toList());
            }
            messages.add(entry);
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("run_id", request.runId().toString());
        body.put("messages", messages);
        if (request.modelId() != null) {
            body.put("model_id", request.modelId()); // the agent rejects unknown fields, so omit when absent
        }
        if (request.conversationId() != null) {
            body.put("conversation_id", request.conversationId().toString()); // only when known, the agent rejects unknown fields
        }
        if (request.artifacts() != null && !request.artifacts().items().isEmpty()) {
            body.put("artifacts", artifactsBody(request.artifacts()));
        }
        if (!request.clientTools().isEmpty()) {
            body.put("client_tools", request.clientTools());
        }
        if (request.memory() != null) {
            body.put("memory", memoryBody(request.memory()));
        }
        if (request.browserConnected()) {
            body.put("browser_connected", true); // the agent rejects unknown fields, so only when true
        }
        return body;
    }

    private static Map<String, Object> memoryBody(AgentMemory memory) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("custom_instructions", memory.customInstructions());
        body.put("search_chats", memory.searchChats());
        body.put("generate_memory", memory.generateMemory());
        body.put("include_sensitive", memory.includeSensitive());
        body.put("documents", documentsBody(memory.documents()));
        return body;
    }

    private static List<Map<String, Object>> documentsBody(List<MemoryDocument> documents) {
        return documents.stream().map(document -> {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", document.id().toString());
            item.put("category", document.category());
            item.put("title", document.title());
            item.put("description", document.description());
            item.put("content", document.content());
            item.put("updated_at", document.updatedAt().toString());
            return item;
        }).toList();
    }

    static Map<String, Object> memoryEditBody(String instruction, String mode, AgentMemory memory) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("instruction", instruction);
        body.put("mode", mode);
        body.put("include_sensitive", memory.includeSensitive());
        body.put("documents", documentsBody(memory.documents()));
        return body; // no model_id: the agent's default
    }

    @Override
    public MemoryEditResult editMemory(UUID userId, String instruction, String mode, AgentMemory memory) {
        JsonNode response;
        try {
            response = agentWebClient.post()
                    .uri("/chat/memory/edit")
                    .header(USER_HEADER, userId.toString())
                    .bodyValue(memoryEditBody(instruction, mode, memory))
                    .retrieve()
                    .bodyToMono(JsonNode.class)
                    .block(MEMORY_EDIT_TIMEOUT);
        } catch (RuntimeException e) {
            throw failure("The agent service could not change the memory", e);
        }
        if (response == null || !response.path("operations").isArray()) {
            throw new AgentCallException("The agent service sent no memory operations", false, null);
        }
        List<Map<String, Object>> operations = json.convertValue(
                response.path("operations"), new TypeReference<List<Map<String, Object>>>() {
                });
        JsonNode usage = response.path("usage");
        return new MemoryEditResult(
                operations, usage.path("input_tokens").asLong(0), usage.path("output_tokens").asLong(0));
    }

    private static Map<String, Object> artifactsBody(ReplyArtifacts artifacts) {
        List<Map<String, Object>> items = new ArrayList<>();
        for (ReplyArtifact artifact : artifacts.items()) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", artifact.id().toString());
            item.put("title", artifact.title());
            item.put("version", artifact.version());
            item.put("updated_at", artifact.updatedAt().toString());
            if (artifact.contentText() != null) {
                item.put("content", artifact.contentText()); // only the one the message is about
            }
            items.add(item);
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("items", items);
        if (artifacts.focusedId() != null) {
            body.put("focused_id", artifacts.focusedId().toString());
        }
        if (artifacts.selection() != null) {
            body.put("selection", artifacts.selection());
        }
        return body;
    }

    @Override
    public Optional<String> suggestTitle(
            UUID userId, String firstMessage, List<String> attachmentNames, String modelId) {
        Map<String, Object> body = titleBody(firstMessage, attachmentNames, modelId);
        try {
            JsonNode response = agentWebClient.post()
                    .uri("/chat/conversations/title")
                    .header(USER_HEADER, userId.toString())
                    .bodyValue(body)
                    .retrieve()
                    .bodyToMono(JsonNode.class)
                    .block(SHORT_TIMEOUT);
            String title = response == null ? "" : text(response, "title").trim();
            return title.isEmpty() ? Optional.empty() : Optional.of(title);
        } catch (RuntimeException e) {
            log.warn("No title from the agent service: {}", e.getMessage());
            return Optional.empty();
        }
    }

    /** The title request: the file names only when there are some, as the agent wants them. */
    static Map<String, Object> titleBody(String firstMessage, List<String> attachmentNames, String modelId) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("first_message", firstMessage.length() > TITLE_SOURCE_LIMIT
                ? firstMessage.substring(0, TITLE_SOURCE_LIMIT) : firstMessage);
        if (attachmentNames != null && !attachmentNames.isEmpty()) {
            body.put("attachment_names", attachmentNames);
        }
        if (modelId != null) {
            body.put("model_id", modelId);
        }
        return body;
    }

    private JsonNode parse(String data) {
        try {
            return json.readTree(data);
        } catch (Exception e) {
            throw new AgentCallException("The agent service sent an unreadable event", false, e);
        }
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node == null ? null : node.get(field);
        return value == null || value.isNull() ? "" : value.asText("");
    }

    private static AgentCallException failure(String message, RuntimeException cause) {
        boolean rejected = cause instanceof WebClientResponseException response
                && response.getStatusCode().is4xxClientError();
        log.warn("{}: {}", message, cause.getMessage());
        return new AgentCallException(message, rejected, cause);
    }
}
