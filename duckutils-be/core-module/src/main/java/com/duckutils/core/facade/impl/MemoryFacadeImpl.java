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
import com.duckutils.common.exceptions.ForbiddenException;
import com.duckutils.core.facade.MemoryFacade;
import com.duckutils.core.service.JwtService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class MemoryFacadeImpl implements MemoryFacade {

    private final MemoryService memoryService;
    private final MemoryEditService editService;
    private final JwtService jwtService;

    @Override
    public MemorySettings settings(UUID userId, String accessToken) {
        requireOwnLogin(accessToken);
        return memoryService.settings(userId);
    }

    @Override
    public MemorySettings saveSettings(UUID userId, String accessToken, MemorySettings settings) {
        requireOwnLogin(accessToken);
        return memoryService.saveSettings(userId, settings);
    }

    @Override
    public List<MemoryDocumentSummary> documents(UUID userId, String accessToken) {
        requireOwnLogin(accessToken);
        return memoryService.documents(userId);
    }

    @Override
    public MemoryDocument document(UUID userId, String accessToken, UUID id) {
        requireOwnLogin(accessToken);
        return memoryService.document(userId, id);
    }

    @Override
    public MemoryDocument create(UUID userId, String accessToken, MemoryDocumentRequest request) {
        requireOwnLogin(accessToken);
        return memoryService.create(userId, request);
    }

    @Override
    public MemoryDocument update(UUID userId, String accessToken, UUID id, MemoryDocumentRequest request) {
        requireOwnLogin(accessToken);
        return memoryService.update(userId, id, request);
    }

    @Override
    public void delete(UUID userId, String accessToken, UUID id) {
        requireOwnLogin(accessToken);
        memoryService.delete(userId, id);
    }

    @Override
    public void deleteAll(UUID userId, String accessToken) {
        requireOwnLogin(accessToken);
        memoryService.deleteAll(userId);
    }

    @Override
    public MemoryEditResponse edit(UUID userId, String accessToken, MemoryEditRequest request) {
        requireOwnLogin(accessToken);
        return editService.edit(userId, request);
    }

    @Override
    public byte[] export(UUID userId, String accessToken) {
        requireOwnLogin(accessToken);
        return memoryService.export(userId);
    }

    @Override
    public List<MemoryVersion> versions(UUID userId, String accessToken, UUID id) {
        requireOwnLogin(accessToken);
        return memoryService.versions(userId, id);
    }

    @Override
    public List<DeletedMemory> deleted(UUID userId, String accessToken) {
        requireOwnLogin(accessToken);
        return memoryService.deleted(userId);
    }

    @Override
    public MemoryDocument restore(UUID userId, String accessToken, UUID versionId) {
        requireOwnLogin(accessToken);
        return memoryService.restore(userId, versionId);
    }

    @Override
    public void purge(UUID userId, String accessToken, UUID id) {
        requireOwnLogin(accessToken);
        memoryService.purge(userId, id);
    }

    @Override
    public List<MemoryChange> suggestions(UUID userId, String accessToken) {
        requireOwnLogin(accessToken);
        return memoryService.suggestions(userId);
    }

    @Override
    public MemoryDocument accept(UUID userId, String accessToken, UUID suggestionId) {
        requireOwnLogin(accessToken);
        return memoryService.accept(userId, suggestionId);
    }

    @Override
    public void dismiss(UUID userId, String accessToken, UUID suggestionId) {
        requireOwnLogin(accessToken);
        memoryService.dismiss(userId, suggestionId);
    }

    private void requireOwnLogin(String accessToken) {
        if (jwtService.extractImpersonator(accessToken) != null) {
            throw new ForbiddenException("Not allowed while signed in as another user");
        }
    }
}
