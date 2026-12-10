package com.duckutils.agent.client;

import com.duckutils.agent.dto.AgentReplyRequest;
import com.duckutils.agent.dto.ModelResponse;
import com.duckutils.agent.exception.AgentCallException;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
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
    void streamReply(AgentReplyRequest request, Consumer<String> onDelta);

    /** A short title for a conversation that starts with {@code firstMessage}; empty when unavailable. */
    Optional<String> suggestTitle(UUID userId, String firstMessage, String modelId);
}
