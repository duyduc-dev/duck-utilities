package com.duckutils.agent.dto;

import com.duckutils.agent.enums.UsageResetScope;

import java.time.Instant;
import java.util.UUID;

/** A reset that can still be used. */
public record UsageResetResponse(UUID id, UsageResetScope scope, Instant expiresAt) {
}
