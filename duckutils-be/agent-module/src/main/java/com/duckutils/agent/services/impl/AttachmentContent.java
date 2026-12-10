package com.duckutils.agent.services.impl;

import com.duckutils.agent.enums.AttachmentKind;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Locale;

/**
 * Decides what an uploaded file really is. The extension must be an allowed one and the bytes must fit it:
 * the file's own content type is never trusted.
 */
final class AttachmentContent {

    static final String ALLOWED = "png, jpg, jpeg, webp, gif, pdf, txt, md, csv";
    private static final int MAX_NAME_LENGTH = 255;

    private AttachmentContent() {
    }

    /** What the file is: the extension to store it with, its content type and its kind. */
    record Detected(String extension, String contentType, AttachmentKind kind) {
    }

    static Detected inspect(String fileName, byte[] bytes) {
        String extension = extensionOf(fileName);
        Detected detected = switch (extension) {
            case "png" -> startsWith(bytes, 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A)
                    ? new Detected("png", "image/png", AttachmentKind.IMAGE) : null;
            case "jpg", "jpeg" -> startsWith(bytes, 0xFF, 0xD8, 0xFF)
                    ? new Detected("jpg", "image/jpeg", AttachmentKind.IMAGE) : null;
            case "gif" -> startsWith(bytes, 'G', 'I', 'F', '8', '7', 'a') || startsWith(bytes, 'G', 'I', 'F', '8', '9', 'a')
                    ? new Detected("gif", "image/gif", AttachmentKind.IMAGE) : null;
            case "webp" -> isWebp(bytes) ? new Detected("webp", "image/webp", AttachmentKind.IMAGE) : null;
            case "pdf" -> startsWith(bytes, '%', 'P', 'D', 'F', '-')
                    ? new Detected("pdf", "application/pdf", AttachmentKind.FILE) : null;
            case "txt" -> isText(bytes) ? new Detected("txt", "text/plain", AttachmentKind.FILE) : null;
            case "md" -> isText(bytes) ? new Detected("md", "text/markdown", AttachmentKind.FILE) : null;
            case "csv" -> isText(bytes) ? new Detected("csv", "text/csv", AttachmentKind.FILE) : null;
            default -> throw new ApiException(ResponseStatus.BAD_REQUEST,
                    "file: unsupported type. Allowed: " + ALLOWED);
        };
        if (detected == null) {
            throw new ApiException(ResponseStatus.BAD_REQUEST,
                    "file: the content does not match the ." + extension + " extension");
        }
        return detected;
    }

    /** Only the name itself: no folders, no control characters, not too long; "file" when nothing is left. */
    static String cleanName(String original) {
        String name = original == null ? "" : original;
        int lastSeparator = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
        name = name.substring(lastSeparator + 1).replaceAll("\\p{Cntrl}", "").strip();
        if (name.isEmpty()) {
            return "file";
        }
        return name.length() > MAX_NAME_LENGTH ? name.substring(name.length() - MAX_NAME_LENGTH) : name;
    }

    private static String extensionOf(String fileName) {
        int dot = fileName.lastIndexOf('.');
        return dot < 0 ? "" : fileName.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    private static boolean startsWith(byte[] bytes, int... magic) {
        if (bytes.length < magic.length) {
            return false;
        }
        for (int i = 0; i < magic.length; i++) {
            if ((bytes[i] & 0xFF) != magic[i]) {
                return false;
            }
        }
        return true;
    }

    /** "RIFF", a 4 byte size, then "WEBP". */
    private static boolean isWebp(byte[] bytes) {
        return bytes.length >= 12
                && Arrays.equals(Arrays.copyOfRange(bytes, 0, 4), "RIFF".getBytes(StandardCharsets.US_ASCII))
                && Arrays.equals(Arrays.copyOfRange(bytes, 8, 12), "WEBP".getBytes(StandardCharsets.US_ASCII));
    }

    /** Valid UTF-8 without NUL bytes. */
    private static boolean isText(byte[] bytes) {
        for (byte b : bytes) {
            if (b == 0) {
                return false;
            }
        }
        try {
            StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes));
            return true;
        } catch (CharacterCodingException e) {
            return false;
        }
    }
}
