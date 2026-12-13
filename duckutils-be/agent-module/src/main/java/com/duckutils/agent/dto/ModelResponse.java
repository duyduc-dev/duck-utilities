package com.duckutils.agent.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

public record ModelResponse(String id, String name, String note, @JsonProperty("isDefault") boolean isDefault) {
}
