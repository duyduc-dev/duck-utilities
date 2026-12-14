package com.duckutils.agent.dto;

import com.duckutils.agent.enums.UsageScope;
import jakarta.validation.constraints.Future;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

import java.time.Instant;

/** {@code count} resets of one window for a user. */
public record GrantResetsRequest(
        @NotNull UsageScope scope,
        @NotNull @Future Instant expiresAt,
        @NotNull @Min(1) @Max(20) Integer count
) {
}
