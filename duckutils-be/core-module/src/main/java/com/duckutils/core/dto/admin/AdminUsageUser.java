package com.duckutils.core.dto.admin;

import com.duckutils.agent.dto.UsageResetResponse;

import java.util.List;
import java.util.UUID;

/** A user with their usage; the limits are the ones in force. */
public record AdminUsageUser(
        UUID userId,
        String email,
        String name,
        long sessionUsed,
        long weekUsed,
        Long sessionLimit,
        Long weekLimit,
        boolean hasOverride,
        List<UsageResetResponse> resets
) {
}
