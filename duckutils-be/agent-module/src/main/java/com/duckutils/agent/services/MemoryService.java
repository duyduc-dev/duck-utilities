package com.duckutils.agent.services;

import com.duckutils.agent.dto.AgentMemory;
import com.duckutils.agent.dto.DeletedMemory;
import com.duckutils.agent.dto.MemoryChange;
import com.duckutils.agent.dto.MemoryDocument;
import com.duckutils.agent.dto.MemoryDocumentRequest;
import com.duckutils.agent.dto.MemoryDocumentSummary;
import com.duckutils.agent.dto.MemorySettings;
import com.duckutils.agent.dto.MemoryVersion;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** What the assistant keeps about a user across chats: their instructions and memory documents. */
public interface MemoryService {

    /** The reply a change that needs the user's confirmation belongs to. */
    record Reply(UUID conversationId, UUID messageId) {
    }

    MemorySettings settings(UUID userId);

    MemorySettings saveSettings(UUID userId, MemorySettings settings);

    /** Oldest first. */
    List<MemoryDocumentSummary> documents(UUID userId);

    /** @throws com.duckutils.common.exceptions.ResourceNotFoundException when the user has no such document */
    MemoryDocument document(UUID userId, UUID id);

    /**
     * @throws com.duckutils.common.exceptions.ApiException bad request for a field that is missing, too long or
     *                                                      holds a secret, and conflict for a title that is taken
     *                                                      or a full memory
     */
    MemoryDocument create(UUID userId, MemoryDocumentRequest request);

    /** As {@link #create}, for the fields that are not null; not found for a document that is not the user's. */
    MemoryDocument update(UUID userId, UUID id, MemoryDocumentRequest request);

    /** @throws com.duckutils.common.exceptions.ResourceNotFoundException when the user has no such document */
    void delete(UUID userId, UUID id);

    /** Removes the documents with every version and waiting suggestion: nothing can be restored. */
    void deleteAll(UUID userId);

    /**
     * Earlier texts of a document, also of a deleted one, newest first.
     *
     * @throws com.duckutils.common.exceptions.ResourceNotFoundException when the user has no such document
     */
    List<MemoryVersion> versions(UUID userId, UUID id);

    /** Latest deleted first. */
    List<DeletedMemory> deleted(UUID userId);

    /**
     * Puts the document of the version back as it was then, recreating a deleted one. Conflict as {@link #create}.
     *
     * @throws com.duckutils.common.exceptions.ResourceNotFoundException when the user has no such version
     */
    MemoryDocument restore(UUID userId, UUID versionId);

    /** @throws com.duckutils.common.exceptions.ResourceNotFoundException when the user has no such deleted one */
    void purge(UUID userId, UUID id);

    void dropOldVersions();

    /** Every change that waits for the user, oldest first. */
    List<MemoryChange> suggestions(UUID userId);

    /** The waiting changes of those replies, by message id; a reply without any is left out. */
    Map<UUID, List<MemoryChange>> suggestionsOfMessages(UUID userId, Collection<UUID> messageIds);

    /**
     * Applies a waiting change and removes it. Returns the document, or null when it was a delete. When it cannot be
     * made, it stays waiting.
     */
    MemoryDocument accept(UUID userId, UUID suggestionId);

    /** @throws com.duckutils.common.exceptions.ResourceNotFoundException when the user has no such suggestion */
    void dismiss(UUID userId, UUID suggestionId);

    /** The documents as a zip: {@code instructions.md} and {@code <category>/<title>.md}. */
    byte[] export(UUID userId);

    /** What to send with a reply, or with an edit by instruction. */
    AgentMemory forReply(UUID userId);

    /**
     * Checks one change the agent asks for. Without {@code confirmFor} it is saved; with it, it is kept as a
     * suggestion of that reply and saved only once the user accepts it. A change that cannot be made comes back as
     * rejected.
     */
    MemoryChange apply(UUID userId, Map<String, Object> change, Reply confirmFor);
}
