package com.duckutils.core.adapter;

import com.duckutils.agent.ports.PdfTranslationFilesPort;
import com.duckutils.common.exceptions.ResourceAlreadyExistsException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.duckutils.storage.dto.CreateBucketRequest;
import com.duckutils.storage.dto.ObjectResponse;
import com.duckutils.storage.dto.UploadObjectRequest;
import com.duckutils.storage.services.StorageService;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.Optional;
import java.util.UUID;

/** Keeps the PDFs of translations in the backend storage. */
@Component
@RequiredArgsConstructor
public class StoragePdfTranslationFiles implements PdfTranslationFilesPort {

    private final StorageService storageService;

    @Override
    public void ensureBuckets() {
        ensureBucket(SOURCE_BUCKET);
        ensureBucket(RESULT_BUCKET);
    }

    @Override
    public void saveSource(String path, MultipartFile file, String fileName) throws IOException {
        UploadObjectRequest request = UploadObjectRequest.builder()
                .bucketId(storageService.getBucketByName(SOURCE_BUCKET).getId())
                .path(path)
                .originalFilename(fileName)
                .contentType("application/pdf")
                .sizeBytes(file.getSize())
                .build();
        storageService.uploadObject(request, file);
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<String> findResult(UUID translationId) {
        UUID bucketId = storageService.getBucketByName(RESULT_BUCKET).getId();
        String name = translationId + ".pdf";
        return storageService.listObjects(bucketId, null).stream()
                .map(ObjectResponse::getPath)
                .filter(path -> path.equals(name) || path.endsWith("_" + name))
                .findFirst();
    }

    @Override
    public byte[] readResult(String path) throws IOException {
        UUID bucketId = storageService.getBucketByName(RESULT_BUCKET).getId();
        return storageService.downloadFile(bucketId, path).getContent();
    }

    private void ensureBucket(String name) {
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
