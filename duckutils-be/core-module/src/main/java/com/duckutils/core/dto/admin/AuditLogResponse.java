package com.duckutils.core.dto.admin;

import com.fasterxml.jackson.databind.JsonNode;

import java.time.Instant;
import java.util.UUID;

public record AuditLogResponse(
        UUID id,
        UUID actorId,
        String actorEmail,
        String action,
        String entityType,
        UUID entityId,
        JsonNode oldValues,
        JsonNode newValues,
        String ipAddress,
        String userAgent,
        Instant createdAt
) {
}
