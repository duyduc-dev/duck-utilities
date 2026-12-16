package com.duckutils.agent.dto;

import jakarta.validation.constraints.Size;

/**
 * Both optional, with the meaning they have in {@link SendMessageRequest}: the agent's default model answers when
 * {@code modelId} is blank.
 */
public record RegenerateRequest(@Size(max = 100) String modelId, Boolean browserConnected) {
}
