package com.duckutils.agent.services;

import com.duckutils.agent.dto.AttachmentDownload;
import com.duckutils.agent.dto.AttachmentResponse;
import com.duckutils.agent.dto.AttachmentView;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The files attached to chat messages. An upload belongs to its user and is "unsent" until it is linked to a
 * message; another user's attachment is always "not found".
 */
public interface ConversationAttachmentService {

    /** The bucket of all chat attachments. */
    String BUCKET = "chat-attachments";
    long MAX_BYTES = 10L * 1024 * 1024;
    int MAX_PER_MESSAGE = 5;

    /** Checks the file (type by content, size) and stores it. Fails with 400 for a file that is not allowed. */
    AttachmentResponse upload(UUID userId, MultipartFile file) throws IOException;

    AttachmentDownload download(UUID userId, UUID id) throws IOException;

    /** Removes an attachment that is not sent yet, and its file. */
    void deleteUnsent(UUID userId, UUID id);

    /**
     * Links unsent attachments of the user to a message, {@code position} following the order given. Runs in
     * the caller's transaction: the message must be saved already. Fails with 400 for more than
     * {@link #MAX_PER_MESSAGE}, duplicates or an attachment that was sent, and with 404 for an unknown one.
     */
    List<AttachmentView> link(UUID userId, UUID messageId, List<UUID> attachmentIds);

    /**
     * Attaches a file the assistant made to its own reply. The agent has already stored the bytes in
     * {@link #BUCKET} at {@code storagePath}, a plain name without folders. Runs in the caller's
     * transaction, if any: the message must be saved already. Fails with 400 for another kind of path
     * and with 404 when there is no such file.
     */
    AttachmentView addGenerated(UUID userId, UUID messageId, String fileName, String storagePath, String contentType);

    /** The attachments of these messages, in message order; messages without any are left out. */
    Map<UUID, List<AttachmentView>> ofMessages(Collection<UUID> messageIds);

    /**
     * Removes unsent attachments older than the retention and the files whose message or conversation
     * is gone. Returns how many files were removed.
     */
    int cleanUp();
}
