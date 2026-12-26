package com.duckutils.agent.client;

import com.duckutils.agent.dto.AgentMemory;
import com.duckutils.agent.dto.AgentReplyRequest;
import com.duckutils.agent.dto.BrowserResultRequest;
import com.duckutils.agent.dto.ClientToolResultRequest;
import com.duckutils.agent.dto.MemoryEditResult;
import com.duckutils.agent.dto.ModelResponse;
import com.duckutils.agent.exception.AgentCallException;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.BiConsumer;
import java.util.function.Consumer;

/** What the conversation feature needs from the agent service. */
public interface ConversationAgent {

    /** The models the agent offers; its default comes first. */
    List<ModelResponse> listModels(UUID userId);

    /**
     * Streams the reply to {@code request}, calling {@code onDelta} with each piece of text, and
     * returns when the reply is complete.
     *
     * @throws AgentCallException when the agent fails or cannot be reached
     */
    default void streamReply(AgentReplyRequest request, Consumer<String> onDelta) {
        streamReply(request, onDelta, (event, data) -> {
        });
    }

    /**
     * Like {@link #streamReply(AgentReplyRequest, Consumer)}, and also calls {@code onToolEvent}
     * with the name ({@code tool_call}, {@code tool_result}, {@code tool_step} for the steps of a tool, or
     * {@code file}, a file made for the user, {@code artifact}, a document the assistant made or changed, or {@code question}, a choice for the user, or {@code thinking}, a piece of the model's reasoning) and
     * the fields of each event. A reply with client tools also gets {@code client_tool_call}, a tool to run on the
     * user's machine. Every reply gets {@code keepalive}, with no fields, while the agent is silent.
     * {@code usage} counts the tokens of the request so far.
     * {@code title} carries in {@code title} the name a Claude model gives the conversation; at most once, never empty.
     * {@code revised} carries in {@code text} the whole new answer, which replaces every piece given so far.
     */
    void streamReply(AgentReplyRequest request, Consumer<String> onDelta, BiConsumer<String, Map<String, Object>> onToolEvent);

    /**
     * Gives the running reply {@code runId} the result of a client tool. Fails with "not found" when the agent is
     * not waiting for this call from this user, and with a conflict when the call already has a result.
     */
    void submitToolResult(UUID userId, UUID runId, ClientToolResultRequest result);

    /**
     * Gives the running reply {@code runId} the result of a {@code browser_request}. Fails with "not found" when the
     * agent is not waiting for this request from this user, or the request already has a result.
     */
    void submitBrowserResult(UUID userId, UUID runId, BrowserResultRequest result);

    /**
     * Asks which changes of the memory documents {@code instruction} calls for; {@code mode} is edit or import.
     *
     * @throws AgentCallException when the agent fails or cannot be reached
     */
    MemoryEditResult editMemory(UUID userId, String instruction, String mode, AgentMemory memory);

    /**
     * A short title for a conversation that starts with {@code firstMessage}; empty when unavailable.
     * {@code firstMessage} may be empty when the message has only attachments: then {@code attachmentNames}
     * (their file names) says what it was.
     */
    Optional<String> suggestTitle(UUID userId, String firstMessage, List<String> attachmentNames, String modelId);
}
