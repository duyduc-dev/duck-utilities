package com.duckutils.core.controller;

import com.duckutils.agent.dto.DeletedMemory;
import com.duckutils.agent.dto.MemoryChange;
import com.duckutils.agent.dto.MemoryDocument;
import com.duckutils.agent.dto.MemoryDocumentRequest;
import com.duckutils.agent.dto.MemoryDocumentSummary;
import com.duckutils.agent.dto.MemoryEditRequest;
import com.duckutils.agent.dto.MemoryEditResponse;
import com.duckutils.agent.dto.MemorySettings;
import com.duckutils.agent.dto.MemoryVersion;
import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.core.facade.MemoryFacade;
import com.duckutils.core.service.AuthenticatedUser;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/memory")
@RequiredArgsConstructor
@Tag(name = "Memory", description = "What the assistant keeps about the signed-in user")
public class MemoryController {

    private final MemoryFacade memoryFacade;

    @GetMapping("/settings")
    public ResponseDto<MemorySettings> settings(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader("Authorization") String authorization) {
        return ResponseDto.success(memoryFacade.settings(user.getId(), token(authorization)));
    }

    @PutMapping("/settings")
    public ResponseDto<MemorySettings> saveSettings(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader("Authorization") String authorization,
            @RequestBody MemorySettings settings) {
        return ResponseDto.success(memoryFacade.saveSettings(user.getId(), token(authorization), settings));
    }

    @GetMapping("/documents")
    public ResponseDto<List<MemoryDocumentSummary>> documents(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader("Authorization") String authorization) {
        return ResponseDto.success(memoryFacade.documents(user.getId(), token(authorization)));
    }

    @GetMapping("/documents/{id}")
    public ResponseDto<MemoryDocument> document(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader("Authorization") String authorization,
            @PathVariable UUID id) {
        return ResponseDto.success(memoryFacade.document(user.getId(), token(authorization), id));
    }

    @PostMapping("/documents")
    public ResponseDto<MemoryDocument> create(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader("Authorization") String authorization,
            @RequestBody MemoryDocumentRequest request) {
        return ResponseDto.success(memoryFacade.create(user.getId(), token(authorization), request));
    }

    @PatchMapping("/documents/{id}")
    public ResponseDto<MemoryDocument> update(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader("Authorization") String authorization,
            @PathVariable UUID id,
            @RequestBody MemoryDocumentRequest request) {
        return ResponseDto.success(memoryFacade.update(user.getId(), token(authorization), id, request));
    }

    @DeleteMapping("/documents/{id}")
    public ResponseDto<Void> delete(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader("Authorization") String authorization,
            @PathVariable UUID id) {
        memoryFacade.delete(user.getId(), token(authorization), id);
        return ResponseDto.success(null);
    }

    @DeleteMapping("/documents")
    public ResponseDto<Void> deleteAll(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader("Authorization") String authorization) {
        memoryFacade.deleteAll(user.getId(), token(authorization));
        return ResponseDto.success(null);
    }

    @PostMapping("/edit")
    public ResponseDto<MemoryEditResponse> edit(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader("Authorization") String authorization,
            @RequestBody MemoryEditRequest request) {
        return ResponseDto.success(memoryFacade.edit(user.getId(), token(authorization), request));
    }

    @GetMapping("/documents/{id}/versions")
    public ResponseDto<List<MemoryVersion>> versions(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader("Authorization") String authorization,
            @PathVariable UUID id) {
        return ResponseDto.success(memoryFacade.versions(user.getId(), token(authorization), id));
    }

    @GetMapping("/deleted")
    public ResponseDto<List<DeletedMemory>> deleted(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader("Authorization") String authorization) {
        return ResponseDto.success(memoryFacade.deleted(user.getId(), token(authorization)));
    }

    @DeleteMapping("/deleted/{id}")
    public ResponseDto<Void> purge(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader("Authorization") String authorization,
            @PathVariable UUID id) {
        memoryFacade.purge(user.getId(), token(authorization), id);
        return ResponseDto.success(null);
    }

    @PostMapping("/versions/{versionId}/restore")
    public ResponseDto<MemoryDocument> restore(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader("Authorization") String authorization,
            @PathVariable UUID versionId) {
        return ResponseDto.success(memoryFacade.restore(user.getId(), token(authorization), versionId));
    }

    @GetMapping("/suggestions")
    public ResponseDto<List<MemoryChange>> suggestions(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader("Authorization") String authorization) {
        return ResponseDto.success(memoryFacade.suggestions(user.getId(), token(authorization)));
    }

    @PostMapping("/suggestions/{suggestionId}/accept")
    public ResponseDto<MemoryDocument> accept(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader("Authorization") String authorization,
            @PathVariable UUID suggestionId) {
        return ResponseDto.success(memoryFacade.accept(user.getId(), token(authorization), suggestionId));
    }

    @DeleteMapping("/suggestions/{suggestionId}")
    public ResponseDto<Void> dismiss(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader("Authorization") String authorization,
            @PathVariable UUID suggestionId) {
        memoryFacade.dismiss(user.getId(), token(authorization), suggestionId);
        return ResponseDto.success(null);
    }

    @GetMapping("/export")
    public ResponseEntity<byte[]> export(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader("Authorization") String authorization) {
        byte[] zip = memoryFacade.export(user.getId(), token(authorization));
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType("application/zip"))
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename("memory.zip").build().toString())
                .body(zip);
    }

    private static String token(String authorization) {
        return authorization.replaceFirst("^Bearer ", "");
    }
}
