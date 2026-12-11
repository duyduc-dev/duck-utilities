package com.duckutils.core.controller;

import com.duckutils.agent.dto.ArtifactAssetResponse;
import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.core.facade.ArtifactFacade;
import com.duckutils.core.service.AuthenticatedUser;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
@Tag(name = "Artifact images", description = "Images placed in the documents of the signed-in user")
public class ArtifactAssetController {

    private final ArtifactFacade artifactFacade;

    /** Uploads one image (multipart field "file") into an artifact; the document refers to it as asset:{id}. */
    @PostMapping(value = "/artifacts/{id}/assets", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseDto<ArtifactAssetResponse> upload(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id,
            @RequestPart("file") MultipartFile file) throws IOException {
        return ResponseDto.success(artifactFacade.uploadAsset(user.getId(), id, file));
    }

    /** The image itself, shown inline. Only images are stored, and the type was checked on upload. */
    @GetMapping("/artifact-assets/{id}")
    public ResponseEntity<byte[]> download(
            @AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) throws IOException {
        var image = artifactFacade.downloadAsset(user.getId(), id);
        ContentDisposition disposition = ContentDisposition.inline()
                .filename(image.fileName(), StandardCharsets.UTF_8)
                .build();
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(image.contentType()))
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .header("X-Content-Type-Options", "nosniff")
                .cacheControl(CacheControl.noStore())
                .contentLength(image.content().length)
                .body(image.content());
    }
}
