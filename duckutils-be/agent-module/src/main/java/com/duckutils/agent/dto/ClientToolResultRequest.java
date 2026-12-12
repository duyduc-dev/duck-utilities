package com.duckutils.agent.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * What a tool that ran on the user's machine gave back. {@code callId} is the one of the {@code client_tool_call}
 * event; {@code content} may be empty, for example for an empty file.
 */
public record ClientToolResultRequest(
        @NotBlank @Size(max = 100) String callId,
        @NotNull @Pattern(regexp = "ok|error|denied") String status,
        @NotNull @Size(max = 100_000) String content
) {
}
