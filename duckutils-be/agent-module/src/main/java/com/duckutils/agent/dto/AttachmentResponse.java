package com.duckutils.agent.dto;

import com.duckutils.agent.enums.AttachmentKind;

import java.util.UUID;

/** An attachment as the frontend reads it (upload response and the {@code attachments} of a message). */
public record AttachmentResponse(UUID id, String fileName, String contentType, long sizeBytes, AttachmentKind kind) {
}
