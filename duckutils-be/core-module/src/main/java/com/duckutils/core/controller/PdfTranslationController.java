package com.duckutils.core.controller;

import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.agent.dto.PdfTranslationResponse;
import com.duckutils.core.facade.PdfTranslationFacade;
import com.duckutils.core.service.AuthenticatedUser;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/translate-pdf")
@RequiredArgsConstructor
@Tag(name = "Translate PDF", description = "PDF translations of the signed-in user")
public class PdfTranslationController {

    private final PdfTranslationFacade translationFacade;

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseDto<PdfTranslationResponse> create(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestPart("file") MultipartFile file,
            @RequestParam String sourceLanguage,
            @RequestParam String targetLanguage) throws IOException {
        return ResponseDto.success(
                translationFacade.createTranslation(
                        user.getId(),
                        file,
                        sourceLanguage,
                        targetLanguage));
    }

    @GetMapping
    public ResponseDto<List<PdfTranslationResponse>> list(@AuthenticationPrincipal AuthenticatedUser user) {
        return ResponseDto.success(translationFacade.listTranslations(user.getId()));
    }

    @GetMapping("/{id}")
    public ResponseDto<PdfTranslationResponse> get(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        return ResponseDto.success(translationFacade.getTranslation(user.getId(), id));
    }

    @PostMapping("/{id}/cancel")
    public ResponseDto<PdfTranslationResponse> cancel(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        return ResponseDto.success(translationFacade.cancelTranslation(user.getId(), id));
    }

    @PostMapping("/{id}/retry")
    public ResponseDto<PdfTranslationResponse> retry(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        return ResponseDto.success(translationFacade.retryTranslation(user.getId(), id));
    }

    @GetMapping("/{id}/download")
    public ResponseEntity<byte[]> download(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id)
            throws IOException {
        PdfTranslationFacade.Download download = translationFacade.downloadTranslatedPdf(user.getId(), id);
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                        .filename(download.fileName(), StandardCharsets.UTF_8)
                        .build()
                        .toString())
                .body(download.content());
    }
}
