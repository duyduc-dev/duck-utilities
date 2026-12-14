package com.duckutils.agent.dto;

import com.duckutils.agent.enums.UsageResetScope;
import jakarta.validation.constraints.Future;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

import java.time.Instant;

/** {@code count} resets for a user, each of one window or of both. */
public record GrantResetsRequest(
        @NotNull UsageResetScope scope,
        @NotNull @Future Instant expiresAt,
        @NotNull @Min(1) @Max(20) Integer count
) {
}
