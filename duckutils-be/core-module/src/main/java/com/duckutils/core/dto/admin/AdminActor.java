package com.duckutils.core.dto.admin;

import java.util.UUID;

/** The admin making a request, with where it came from (kept in the audit log). */
public record AdminActor(UUID id, String ipAddress, String userAgent) {
}
