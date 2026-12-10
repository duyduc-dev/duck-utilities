package com.duckutils.agent.dto;

import com.duckutils.agent.enums.AttachmentKind;

import java.util.UUID;

/**
 * An attachment as the agent gets it: where to read the file. {@code bucket} is the bucket name and
 * {@code path} the object path in it, as for the PDF tasks.
 */
public record AgentAttachment(
        UUID id, String fileName, String contentType, AttachmentKind kind, String bucket, String path) {
}
