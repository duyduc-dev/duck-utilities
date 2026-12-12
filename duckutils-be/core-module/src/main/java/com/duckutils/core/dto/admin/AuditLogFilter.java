package com.duckutils.core.dto.admin;

import java.time.Instant;
import java.util.UUID;

/** Every field is optional; a blank one does not filter. */
public record AuditLogFilter(
        String action,
        UUID actorId,
        String entityType,
        UUID entityId,
        Instant from,
        Instant to
) {
}
