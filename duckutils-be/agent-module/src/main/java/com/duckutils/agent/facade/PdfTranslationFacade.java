package com.duckutils.agent.facade;

import com.duckutils.agent.dto.pdftranslation.PdfTranslationResponse;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

/** Translations of the user with this email; those of others do not exist for them. */
public interface PdfTranslationFacade {

    record Download(String fileName, byte[] content) {
    }

    PdfTranslationResponse create(String email, MultipartFile file, String sourceLanguage, String targetLanguage)
            throws IOException;

    List<PdfTranslationResponse> list(String email);

    PdfTranslationResponse get(String email, UUID id);

    PdfTranslationResponse cancel(String email, UUID id);

    PdfTranslationResponse retry(String email, UUID id);

    Download download(String email, UUID id) throws IOException;
}
