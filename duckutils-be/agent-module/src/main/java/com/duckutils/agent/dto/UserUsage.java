package com.duckutils.agent.dto;

import java.util.List;

/** What the admin sees of one user: the limits are the ones in force. */
public record UserUsage(
        long sessionUsed,
        long weekUsed,
        Long sessionLimit,
        Long weekLimit,
        boolean hasOverride,
        List<UsageResetResponse> resets
) {
}
