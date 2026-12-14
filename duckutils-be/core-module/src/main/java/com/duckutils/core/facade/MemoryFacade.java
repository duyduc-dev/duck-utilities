package com.duckutils.core.facade;

import com.duckutils.agent.dto.DeletedMemory;
import com.duckutils.agent.dto.MemoryChange;
import com.duckutils.agent.dto.MemoryDocument;
import com.duckutils.agent.dto.MemoryDocumentRequest;
import com.duckutils.agent.dto.MemoryDocumentSummary;
import com.duckutils.agent.dto.MemoryEditRequest;
import com.duckutils.agent.dto.MemoryEditResponse;
import com.duckutils.agent.dto.MemorySettings;
import com.duckutils.agent.dto.MemoryVersion;

import java.util.List;
import java.util.UUID;

/** The memory of a user; an admin signed in as the user has the same access. */
public interface MemoryFacade {

    MemorySettings settings(UUID userId);

    MemorySettings saveSettings(UUID userId, MemorySettings settings);

    List<MemoryDocumentSummary> documents(UUID userId);

    MemoryDocument document(UUID userId, UUID id);

    MemoryDocument create(UUID userId, MemoryDocumentRequest request);

    MemoryDocument update(UUID userId, UUID id, MemoryDocumentRequest request);

    void delete(UUID userId, UUID id);

    void deleteAll(UUID userId);

    MemoryEditResponse edit(UUID userId, MemoryEditRequest request);

    byte[] export(UUID userId);

    List<MemoryVersion> versions(UUID userId, UUID id);

    List<DeletedMemory> deleted(UUID userId);

    MemoryDocument restore(UUID userId, UUID versionId);

    void purge(UUID userId, UUID id);

    List<MemoryChange> suggestions(UUID userId);

    MemoryDocument accept(UUID userId, UUID suggestionId);

    void dismiss(UUID userId, UUID suggestionId);
}
