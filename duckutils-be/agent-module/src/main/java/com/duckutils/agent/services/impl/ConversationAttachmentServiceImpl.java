package com.duckutils.agent.services.impl;

import com.duckutils.agent.config.ConversationProperties;
import com.duckutils.agent.dto.AgentAttachment;
import com.duckutils.agent.dto.AttachmentDownload;
import com.duckutils.agent.dto.AttachmentResponse;
import com.duckutils.agent.dto.AttachmentView;
import com.duckutils.agent.entities.AgentConversationAttachment;
import com.duckutils.agent.enums.AttachmentKind;
import com.duckutils.agent.repositories.AgentConversationAttachmentRepository;
import com.duckutils.agent.services.ConversationAttachmentService;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ResourceAlreadyExistsException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.duckutils.storage.dto.CreateBucketRequest;
import com.duckutils.storage.dto.UploadObjectRequest;
import com.duckutils.storage.services.StorageService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * The attachment rows hold the metadata of each file; the storage module only keeps the bytes, in the
 * {@link #BUCKET} bucket under the row's {@code storagePath}.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class ConversationAttachmentServiceImpl implements ConversationAttachmentService {

    private final AgentConversationAttachmentRepository attachments;
    private final StorageService storage;
    private final TransactionTemplate transaction;
    private final ConversationProperties properties;

    /** {name}.{ext}: what the agent names the files it makes, e.g. {run id}_{uuid}.pdf. */
    /** The pictures that are shown on a reply. An SVG is not one of them: it is a file, because it can hold scripts. */
    private static final Set<String> SHOWN_IMAGE_TYPES = Set.of("image/png", "image/jpeg", "image/gif", "image/webp");
    private static final Pattern CONTENT_TYPE = Pattern.compile("[a-z0-9][a-z0-9.+-]*/[a-z0-9][a-z0-9.+-]*");
    private static final Pattern GENERATED_PATH = Pattern.compile("[A-Za-z0-9_-]{1,100}\\.[a-z0-9]{1,10}");

    private volatile UUID bucketId;

    @Override
    public AttachmentResponse upload(UUID userId, MultipartFile file) throws IOException {
        if (file == null || file.isEmpty()) {
            throw badRequest("file: is empty");
        }
        if (file.getSize() > MAX_BYTES) {
            throw badRequest("file: larger than " + (MAX_BYTES / 1024 / 1024) + " MB");
        }
        String fileName = AttachmentContent.cleanName(file.getOriginalFilename());
        AttachmentContent.Detected detected = AttachmentContent.inspect(fileName, file.getBytes());
        UUID bucket = bucketId(); // outside the transaction: a lost race on creating it must not poison it

        UUID id = UUID.randomUUID();
        String path = id + "." + detected.extension();
        UploadObjectRequest upload = UploadObjectRequest.builder()
                .bucketId(bucket)
                .path(path)
                .originalFilename(fileName)
                .contentType(detected.contentType())
                .sizeBytes(file.getSize())
                .build();
        AgentConversationAttachment attachment = new AgentConversationAttachment();
        attachment.setId(id);
        attachment.setUserId(userId);
        attachment.setFileName(fileName);
        attachment.setContentType(detected.contentType());
        attachment.setSizeBytes(file.getSize());
        attachment.setStoragePath(path);
        attachment.setKind(detected.kind());
        try {
            transaction.executeWithoutResult(status -> {
                try {
                    storage.uploadObject(upload, file);
                } catch (IOException e) {
                    throw new UncheckedIOException(e);
                }
                attachments.saveAndFlush(attachment);
            });
        } catch (UncheckedIOException e) {
            throw e.getCause();
        }
        return view(attachment).info();
    }

    @Override
    public AttachmentDownload download(UUID userId, UUID id) throws IOException {
        AgentConversationAttachment attachment = own(userId, id);
        byte[] content = storage.downloadFile(bucketId(), attachment.getStoragePath()).getContent();
        return new AttachmentDownload(
                attachment.getFileName(), attachment.getContentType(), attachment.getKind(), content);
    }

    @Override
    public void deleteUnsent(UUID userId, UUID id) {
        AgentConversationAttachment attachment = own(userId, id);
        if (attachment.getMessageId() != null) {
            throw new ApiException(ResponseStatus.CONFLICT, "The attachment is already sent with a message");
        }
        remove(attachment);
    }

    @Override
    public List<AttachmentView> link(UUID userId, UUID messageId, List<UUID> attachmentIds) {
        if (attachmentIds == null || attachmentIds.isEmpty()) {
            return List.of();
        }
        if (attachmentIds.size() > MAX_PER_MESSAGE) {
            throw badRequest("attachmentIds: at most " + MAX_PER_MESSAGE + " attachments per message");
        }
        if (new HashSet<>(attachmentIds).size() != attachmentIds.size()) {
            throw badRequest("attachmentIds: the same attachment is listed twice");
        }
        for (int position = 0; position < attachmentIds.size(); position++) {
            UUID id = attachmentIds.get(position);
            if (attachments.link(id, userId, messageId, position) == 0) {
                throw attachments.findByIdAndUserId(id, userId).isPresent()
                        ? badRequest("attachmentIds: already sent with a message: " + id)
                        : new ResourceNotFoundException("Attachment not found: " + id);
            }
        }
        return ofMessages(List.of(messageId)).getOrDefault(messageId, List.of());
    }

    @Override
    public AttachmentView addGenerated(
            UUID userId, UUID messageId, String fileName, String storagePath, String contentType) {
        // the name comes from the agent, but it is checked all the same: no folders, nothing but a name
        if (storagePath == null || !GENERATED_PATH.matcher(storagePath).matches()) {
            throw badRequest("storagePath: not a plain file name");
        }
        UUID bucket = bucketId(); // outside the transaction, like in upload

        // the storage lookup reads a lazy relation, so it needs a transaction of its own here
        Long size = transaction.execute(status -> storage.getObject(bucket, storagePath).getSizeBytes());

        AgentConversationAttachment attachment = new AgentConversationAttachment();
        attachment.setId(UUID.randomUUID());
        attachment.setUserId(userId);
        attachment.setMessageId(messageId);
        attachment.setFileName(AttachmentContent.cleanName(fileName));

        // "image/svg+xml; charset=utf-8" is stored as "image/svg+xml"; anything that is not a type becomes a plain download
        String type = contentType == null ? "" : contentType.split(";")[0].strip().toLowerCase(Locale.ROOT);
        String safeType = CONTENT_TYPE.matcher(type).matches() ? type : "application/octet-stream";
        attachment.setContentType(safeType);
        attachment.setSizeBytes(size);
        attachment.setStoragePath(storagePath);

        // a picture the assistant drew is shown on the reply; any other file, an SVG included, is a download
        boolean isShownImage = SHOWN_IMAGE_TYPES.contains(safeType);
        attachment.setKind(isShownImage ? AttachmentKind.IMAGE : AttachmentKind.FILE);
        attachment.setPosition(attachments.findByMessageIdInOrderByMessageIdAscPositionAsc(List.of(messageId)).size());
        return view(attachments.saveAndFlush(attachment));
    }

    @Override
    public Map<UUID, List<AttachmentView>> ofMessages(Collection<UUID> messageIds) {
        if (messageIds.isEmpty()) {
            return Map.of();
        }
        Map<UUID, List<AttachmentView>> byMessage = new LinkedHashMap<>();
        for (AgentConversationAttachment row : attachments.findByMessageIdInOrderByMessageIdAscPositionAsc(messageIds)) {
            byMessage.computeIfAbsent(row.getMessageId(), key -> new ArrayList<>()).add(view(row));
        }
        return byMessage;
    }

    @Override
    public int cleanUp() {
        int removed = 0;
        List<AgentConversationAttachment> stale = attachments
                .findByMessageIdIsNullAndCreatedAtBefore(Instant.now().minus(properties.getAttachmentTtl()));
        for (AgentConversationAttachment attachment : stale) {
            try {
                remove(attachment);
                removed++;
            } catch (RuntimeException e) {
                log.warn("Could not remove the unsent attachment {}: {}", attachment.getId(), e.getMessage());
            }
        }

        // A deleted message or conversation takes its rows with it, so what is left of them is files
        // that no row names any more.
        UUID bucket;
        try {
            bucket = bucketId();
        } catch (RuntimeException e) {
            return removed; // no bucket, nothing stored
        }
        for (String path : attachments
                .findUnreferencedPaths(bucket, Instant.now().minus(properties.getAttachmentOrphanGrace()))) {
            try {
                storage.deleteObject(bucket, path);
                removed++;
            } catch (ResourceNotFoundException alreadyGone) {
                // nothing to do
            } catch (RuntimeException e) {
                log.warn("Could not remove the file {}: {}", path, e.getMessage());
            }
        }
        return removed;
    }

    /** Deletes the file, then the row; a file that is already gone is fine, and a failed row delete is retried. */
    private void remove(AgentConversationAttachment attachment) {
        try {
            storage.deleteObject(bucketId(), attachment.getStoragePath());
        } catch (ResourceNotFoundException alreadyGone) {
            // the row is all that is left
        }
        transaction.executeWithoutResult(status -> attachments.delete(attachment));
    }

    private AgentConversationAttachment own(UUID userId, UUID id) {
        return attachments.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Attachment not found"));
    }

    private static AttachmentView view(AgentConversationAttachment row) {
        return new AttachmentView(
                new AttachmentResponse(
                        row.getId(), row.getFileName(), row.getContentType(), row.getSizeBytes(), row.getKind()),
                new AgentAttachment(
                        row.getId(), row.getFileName(), row.getContentType(), row.getKind(), BUCKET,
                        row.getStoragePath()));
    }

    /** The id of the bucket, which is created the first time. */
    private UUID bucketId() {
        UUID known = bucketId;
        if (known != null) {
            return known;
        }
        UUID id;
        try {
            id = storage.getBucketByName(BUCKET).getId();
        } catch (ResourceNotFoundException missing) {
            try {
                id = storage.createBucket(CreateBucketRequest.builder().name(BUCKET).build()).getId();
            } catch (ResourceAlreadyExistsException | DataIntegrityViolationException createdMeanwhile) {
                id = storage.getBucketByName(BUCKET).getId();
            }
        }
        bucketId = id;
        return id;
    }

    private static ApiException badRequest(String message) {
        return new ApiException(ResponseStatus.BAD_REQUEST, message);
    }
}
