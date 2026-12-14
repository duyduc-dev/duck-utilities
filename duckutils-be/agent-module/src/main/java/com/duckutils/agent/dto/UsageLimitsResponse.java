package com.duckutils.agent.dto;

import java.time.Instant;
import java.util.List;

/** Where a user stands against the limits. */
public record UsageLimitsResponse(Window session, Window week, List<UsageResetResponse> resets) {

    /** {@code limit} null is unlimited; {@code startedAt} and {@code resetsAt} are null when no window is active. */
    public record Window(Long limit, long used, Instant startedAt, Instant resetsAt, long windowSeconds) {
    }
}
