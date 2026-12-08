package com.duckutils.core.controller;

import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.agent.dto.PdfTranslationResponse;
import com.duckutils.agent.services.PdfTranslationService;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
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

    private final PdfTranslationService translationService;

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseDto<PdfTranslationResponse> create(
            @AuthenticationPrincipal UserDetails user,
            @RequestPart("file") MultipartFile file,
            @RequestParam String sourceLanguage,
            @RequestParam String targetLanguage) throws IOException {
        return ResponseDto.success(
                translationService.createTranslation(
                        user.getUsername(),
                        file,
                        sourceLanguage,
                        targetLanguage));
    }

    @GetMapping
    public ResponseDto<List<PdfTranslationResponse>> list(@AuthenticationPrincipal UserDetails user) {
        return ResponseDto.success(translationService.listTranslations(user.getUsername()));
    }

    @GetMapping("/{id}")
    public ResponseDto<PdfTranslationResponse> get(@AuthenticationPrincipal UserDetails user, @PathVariable UUID id) {
        return ResponseDto.success(translationService.getTranslation(user.getUsername(), id));
    }

    @PostMapping("/{id}/cancel")
    public ResponseDto<PdfTranslationResponse> cancel(@AuthenticationPrincipal UserDetails user, @PathVariable UUID id) {
        return ResponseDto.success(translationService.cancelTranslation(user.getUsername(), id));
    }

    @PostMapping("/{id}/retry")
    public ResponseDto<PdfTranslationResponse> retry(@AuthenticationPrincipal UserDetails user, @PathVariable UUID id) {
        return ResponseDto.success(translationService.retryTranslation(user.getUsername(), id));
    }

    @GetMapping("/{id}/download")
    public ResponseEntity<byte[]> download(@AuthenticationPrincipal UserDetails user, @PathVariable UUID id)
            throws IOException {
        PdfTranslationService.Download download = translationService.downloadTranslatedPdf(user.getUsername(), id);
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                        .filename(download.fileName(), StandardCharsets.UTF_8)
                        .build()
                        .toString())
                .body(download.content());
    }
}
