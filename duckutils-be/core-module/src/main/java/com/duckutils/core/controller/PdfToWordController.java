package com.duckutils.core.controller;

import com.duckutils.agent.dto.PdfToWordResponse;
import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.core.facade.PdfToWordFacade;
import com.duckutils.core.service.AuthenticatedUser;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/pdf-to-word")
@RequiredArgsConstructor
@Tag(name = "PDF to Word", description = "PDF to Word conversions of the signed-in user")
public class PdfToWordController {

    private static final MediaType WORD = MediaType.parseMediaType(
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document");

    private final PdfToWordFacade conversionFacade;

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseDto<PdfToWordResponse> create(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestPart("file") MultipartFile file,
            @RequestParam(defaultValue = "auto") String sourceLanguage) throws IOException {
        return ResponseDto.success(
                conversionFacade.createConversion(user.getId(), file, sourceLanguage));
    }

    @GetMapping
    public ResponseDto<List<PdfToWordResponse>> list(@AuthenticationPrincipal AuthenticatedUser user) {
        return ResponseDto.success(conversionFacade.listConversions(user.getId()));
    }

    @GetMapping("/{id}")
    public ResponseDto<PdfToWordResponse> get(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        return ResponseDto.success(conversionFacade.getConversion(user.getId(), id));
    }

    @PostMapping("/{id}/cancel")
    public ResponseDto<PdfToWordResponse> cancel(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        return ResponseDto.success(conversionFacade.cancelConversion(user.getId(), id));
    }

    @PostMapping("/{id}/retry")
    public ResponseDto<PdfToWordResponse> retry(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        return ResponseDto.success(conversionFacade.retryConversion(user.getId(), id));
    }

    @GetMapping("/{id}/download")
    public ResponseEntity<byte[]> download(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id)
            throws IOException {
        return conversionFacade.downloadWordFile(user.getId(), id).asAttachment(WORD);
    }
}
