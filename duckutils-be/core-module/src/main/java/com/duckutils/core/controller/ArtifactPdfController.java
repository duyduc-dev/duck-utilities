package com.duckutils.core.controller;

import com.duckutils.agent.client.AgentDocumentClient;
import com.duckutils.agent.exception.AgentCallException;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/artifacts")
@RequiredArgsConstructor
@Tag(name = "Artifact PDF", description = "Prints a document to a PDF")
public class ArtifactPdfController {

    private final AgentDocumentClient documentClient;

    public record PdfRequest(@NotBlank @Size(max = 8_000_000) String html) {
    }

    /** The PDF of a self-contained HTML page, which the frontend builds from the document. */
    @PostMapping("/pdf")
    public ResponseEntity<byte[]> pdf(@Valid @RequestBody PdfRequest request) {
        byte[] content;
        try {
            content = documentClient.toPdf(request.html());
        } catch (AgentCallException e) {
            throw new ApiException(
                    e.isRejected() ? ResponseStatus.BAD_REQUEST : ResponseStatus.EXTERNAL_SERVICE_ERROR,
                    "The document could not be printed");
        }
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .cacheControl(CacheControl.noStore())
                .contentLength(content.length)
                .body(content);
    }
}
