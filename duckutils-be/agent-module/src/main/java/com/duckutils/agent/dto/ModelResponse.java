package com.duckutils.agent.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

/** {@code provider} is empty for the agent's normal models, and "claude" for the models of the Claude agents. */
public record ModelResponse(
        String id,
        String name,
        String note,
        @JsonProperty("isDefault") boolean isDefault,
        String provider
) {
}
