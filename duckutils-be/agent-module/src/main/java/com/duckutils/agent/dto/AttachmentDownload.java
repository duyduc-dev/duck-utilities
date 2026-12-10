package com.duckutils.agent.dto;

import com.duckutils.agent.enums.AttachmentKind;

/** The bytes of an attachment with what is needed to serve them. */
public record AttachmentDownload(String fileName, String contentType, AttachmentKind kind, byte[] content) {
}
