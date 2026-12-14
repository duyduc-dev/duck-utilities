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

/** Every call is refused when {@code accessToken} is that of an admin signed in as the user. */
public interface MemoryFacade {

    MemorySettings settings(UUID userId, String accessToken);

    MemorySettings saveSettings(UUID userId, String accessToken, MemorySettings settings);

    List<MemoryDocumentSummary> documents(UUID userId, String accessToken);

    MemoryDocument document(UUID userId, String accessToken, UUID id);

    MemoryDocument create(UUID userId, String accessToken, MemoryDocumentRequest request);

    MemoryDocument update(UUID userId, String accessToken, UUID id, MemoryDocumentRequest request);

    void delete(UUID userId, String accessToken, UUID id);

    void deleteAll(UUID userId, String accessToken);

    MemoryEditResponse edit(UUID userId, String accessToken, MemoryEditRequest request);

    byte[] export(UUID userId, String accessToken);

    List<MemoryVersion> versions(UUID userId, String accessToken, UUID id);

    List<DeletedMemory> deleted(UUID userId, String accessToken);

    MemoryDocument restore(UUID userId, String accessToken, UUID versionId);

    void purge(UUID userId, String accessToken, UUID id);

    List<MemoryChange> suggestions(UUID userId, String accessToken);

    MemoryDocument accept(UUID userId, String accessToken, UUID suggestionId);

    void dismiss(UUID userId, String accessToken, UUID suggestionId);
}
