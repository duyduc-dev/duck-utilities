package com.duckutils.core.facade.impl;

import com.duckutils.agent.dto.DeletedMemory;
import com.duckutils.agent.dto.MemoryChange;
import com.duckutils.agent.dto.MemoryDocument;
import com.duckutils.agent.dto.MemoryDocumentRequest;
import com.duckutils.agent.dto.MemoryDocumentSummary;
import com.duckutils.agent.dto.MemoryEditRequest;
import com.duckutils.agent.dto.MemoryEditResponse;
import com.duckutils.agent.dto.MemorySettings;
import com.duckutils.agent.dto.MemoryVersion;
import com.duckutils.agent.services.MemoryEditService;
import com.duckutils.agent.services.MemoryService;
import com.duckutils.core.facade.MemoryFacade;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class MemoryFacadeImpl implements MemoryFacade {

    private final MemoryService memoryService;
    private final MemoryEditService editService;

    @Override
    public MemorySettings settings(UUID userId) {
        return memoryService.settings(userId);
    }

    @Override
    public MemorySettings saveSettings(UUID userId, MemorySettings settings) {
        return memoryService.saveSettings(userId, settings);
    }

    @Override
    public List<MemoryDocumentSummary> documents(UUID userId) {
        return memoryService.documents(userId);
    }

    @Override
    public MemoryDocument document(UUID userId, UUID id) {
        return memoryService.document(userId, id);
    }

    @Override
    public MemoryDocument create(UUID userId, MemoryDocumentRequest request) {
        return memoryService.create(userId, request);
    }

    @Override
    public MemoryDocument update(UUID userId, UUID id, MemoryDocumentRequest request) {
        return memoryService.update(userId, id, request);
    }

    @Override
    public void delete(UUID userId, UUID id) {
        memoryService.delete(userId, id);
    }

    @Override
    public void deleteAll(UUID userId) {
        memoryService.deleteAll(userId);
    }

    @Override
    public MemoryEditResponse edit(UUID userId, MemoryEditRequest request) {
        return editService.edit(userId, request);
    }

    @Override
    public byte[] export(UUID userId) {
        return memoryService.export(userId);
    }

    @Override
    public List<MemoryVersion> versions(UUID userId, UUID id) {
        return memoryService.versions(userId, id);
    }

    @Override
    public List<DeletedMemory> deleted(UUID userId) {
        return memoryService.deleted(userId);
    }

    @Override
    public MemoryDocument restore(UUID userId, UUID versionId) {
        return memoryService.restore(userId, versionId);
    }

    @Override
    public void purge(UUID userId, UUID id) {
        memoryService.purge(userId, id);
    }

    @Override
    public List<MemoryChange> suggestions(UUID userId) {
        return memoryService.suggestions(userId);
    }

    @Override
    public MemoryDocument accept(UUID userId, UUID suggestionId) {
        return memoryService.accept(userId, suggestionId);
    }

    @Override
    public void dismiss(UUID userId, UUID suggestionId) {
        memoryService.dismiss(userId, suggestionId);
    }
}
