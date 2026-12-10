package com.duckutils.agent.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** {@code modelId} is optional: the agent's default model answers when it is blank. */
public record SendMessageRequest(
        @NotBlank @Size(max = 32000) String content,
        @Size(max = 100) String modelId
) {
}
