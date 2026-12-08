package com.duckutils.core.service;

import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ResourceAlreadyExistsException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.duckutils.storage.dto.CreateBucketRequest;
import com.duckutils.storage.dto.UploadObjectRequest;
import com.duckutils.storage.services.StorageService;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Set;
import java.util.UUID;

/** The stored files of agent tasks. The agent reads and writes the same buckets. */
@Component
@RequiredArgsConstructor
public class TaskFiles {

    public static final Set<String> LANGUAGES = Set.of(
            "en",
            "vi",
            "ja",
            "zh",
            "ko",
            "fr",
            "de",
            "es"
    );
    private static final String AUTO = "auto";
    private static final byte[] PDF_MAGIC = "%PDF-".getBytes(StandardCharsets.US_ASCII);
    private static final int MAX_NAME_LENGTH = 255;

    private final StorageService storageService;

    /** A stored source PDF: the id of the task it belongs to, its path and the user's file name. */
    public record SourcePdf(UUID id, String path, String fileName) {
    }

    public void requireSourceLanguage(String language) {
        boolean isSupported = AUTO.equals(language) || LANGUAGES.contains(language);
        if (!isSupported) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, "sourceLanguage: unsupported language");
        }
    }

    /** Check everything else about the request first: this stores the file. */
    public SourcePdf storeSource(
            MultipartFile file,
            String sourceBucket,
            String resultBucket
    ) throws IOException {
        // the content must start like a PDF, whatever the file is called
        try (InputStream content = file.getInputStream()) {
            byte[] start = content.readNBytes(PDF_MAGIC.length);
            if (!Arrays.equals(start, PDF_MAGIC)) {
                throw new ApiException(ResponseStatus.BAD_REQUEST, "file: must be a PDF");
            }
        }

        // keep only the name itself: no folders, no control characters, not too long
        String originalName = file.getOriginalFilename() == null ? "" : file.getOriginalFilename();
        int lastSeparator = Math.max(originalName.lastIndexOf('/'), originalName.lastIndexOf('\\'));
        String fileName = originalName.substring(lastSeparator + 1).replaceAll("\\p{Cntrl}", "").strip();
        if (fileName.isEmpty()) {
            fileName = "document.pdf";
        }
        if (fileName.length() > MAX_NAME_LENGTH) {
            fileName = fileName.substring(fileName.length() - MAX_NAME_LENGTH);
        }

        UUID id = UUID.randomUUID();
        String path = id + ".pdf";
        ensureBuckets(sourceBucket, resultBucket);
        UploadObjectRequest upload = UploadObjectRequest.builder()
                .bucketId(storageService.getBucketByName(sourceBucket).getId())
                .path(path)
                .originalFilename(fileName)
                .contentType("application/pdf")
                .sizeBytes(file.getSize())
                .build();
        storageService.uploadObject(upload, file);

        return new SourcePdf(id, path, fileName);
    }

    /** Creates the buckets that are missing. */
    public void ensureBuckets(String... names) {
        for (String name : names) {
            try {
                storageService.getBucketByName(name);
            } catch (ResourceNotFoundException missing) {
                try {
                    storageService.createBucket(CreateBucketRequest.builder()
                            .name(name)
                            .build());
                } catch (ResourceAlreadyExistsException | DataIntegrityViolationException createdMeanwhile) {
                    // another request created it first
                }
            }
        }
    }

    public byte[] read(String bucket, String path) throws IOException {
        UUID bucketId = storageService.getBucketByName(bucket).getId();
        return storageService.downloadFile(bucketId, path).getContent();
    }
}
