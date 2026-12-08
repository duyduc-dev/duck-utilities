package com.duckutils.agent.ports;

import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.Optional;
import java.util.UUID;

/** The PDFs of translations. The agent reads and writes the same buckets. */
public interface PdfTranslationFilesPort {

    String SOURCE_BUCKET = "translate-pdf-sources";
    String RESULT_BUCKET = "translate-pdf-results";

    /** Creates the buckets that are missing. */
    void ensureBuckets();

    void saveSource(String path, MultipartFile file, String fileName) throws IOException;

    /** The stored name of a finished translation: the agent uploads it as {@code [<run id>_]<id>.pdf}. */
    Optional<String> findResult(UUID translationId);

    byte[] readResult(String path) throws IOException;
}
