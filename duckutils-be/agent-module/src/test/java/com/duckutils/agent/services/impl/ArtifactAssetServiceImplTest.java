package com.duckutils.agent.services.impl;

import com.duckutils.agent.dto.ArtifactAssetResponse;
import com.duckutils.agent.entities.AgentArtifact;
import com.duckutils.agent.entities.AgentArtifactAsset;
import com.duckutils.agent.repositories.AgentArtifactAssetRepository;
import com.duckutils.agent.repositories.AgentArtifactRepository;
import com.duckutils.agent.services.ArtifactAssetService;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.duckutils.storage.dto.BucketResponse;
import com.duckutils.storage.dto.FileDownloadResponse;
import com.duckutils.storage.dto.UploadObjectRequest;
import com.duckutils.storage.services.StorageService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ArtifactAssetServiceImplTest {

    @Mock AgentArtifactAssetRepository assets;
    @Mock AgentArtifactRepository artifacts;
    @Mock StorageService storage;

    ArtifactAssetServiceImpl service;

    final UUID userId = UUID.randomUUID();
    final UUID otherUserId = UUID.randomUUID();
    final UUID bucketId = UUID.randomUUID();
    final UUID artifactId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        when(storage.getBucketByName(ArtifactAssetServiceImpl.BUCKET))
                .thenReturn(BucketResponse.builder().id(bucketId).name(ArtifactAssetServiceImpl.BUCKET).build());
        when(assets.saveAndFlush(any(AgentArtifactAsset.class))).thenAnswer(call -> call.getArgument(0));
        when(artifacts.findByIdAndUserId(artifactId, userId)).thenReturn(Optional.of(new AgentArtifact()));
        service = new ArtifactAssetServiceImpl(assets, artifacts, storage,
                new TransactionTemplate(mock(PlatformTransactionManager.class)));
    }

    private static MockMultipartFile image(String name) {
        return new MockMultipartFile("file", name, "application/octet-stream", AttachmentContentTest.PNG);
    }

    @Test
    void anImageIsStoredInItsBucketAndTheRowKeepsTheMetadata() throws Exception {
        MockMultipartFile file = image("../cat.PNG");

        ArtifactAssetResponse response = service.upload(userId, artifactId, file);

        assertThat(response.fileName()).isEqualTo("cat.PNG");
        assertThat(response.contentType()).isEqualTo("image/png"); // from the content, not the request
        var upload = ArgumentCaptor.forClass(UploadObjectRequest.class);
        verify(storage).uploadObject(upload.capture(), eq(file));
        assertThat(upload.getValue().getBucketId()).isEqualTo(bucketId);
        assertThat(upload.getValue().getPath()).isEqualTo(response.id() + ".png");
        var saved = ArgumentCaptor.forClass(AgentArtifactAsset.class);
        verify(assets).saveAndFlush(saved.capture());
        assertThat(saved.getValue().getArtifactId()).isEqualTo(artifactId);
        assertThat(saved.getValue().getUserId()).isEqualTo(userId);
    }

    @Test
    void anotherUsersArtifactTakesNoImagesAndNothingIsStored() throws Exception {
        assertThatThrownBy(() -> service.upload(otherUserId, artifactId, image("cat.png")))
                .isInstanceOf(ResourceNotFoundException.class);

        verify(storage, never()).uploadObject(any(), any());
        verify(assets, never()).saveAndFlush(any());
    }

    @Test
    void onlyRealImagesOfAReasonableSizeAreTaken() throws Exception {
        var notAnImage = new MockMultipartFile("file", "notes.txt", "text/plain", "hello".getBytes());
        var lying = new MockMultipartFile("file", "cat.png", "image/png", "not a png".getBytes());
        var empty = new MockMultipartFile("file", "cat.png", "image/png", new byte[0]);
        var pdf = new MockMultipartFile("file", "doc.pdf", "application/pdf", "%PDF-1.4".getBytes());

        for (var file : List.of(notAnImage, lying, empty, pdf)) {
            assertThatThrownBy(() -> service.upload(userId, artifactId, file)).isInstanceOf(ApiException.class);
        }

        verify(storage, never()).uploadObject(any(), any());
    }

    @Test
    void aDocumentHoldsOnlyAFewImages() {
        when(assets.countByArtifactId(artifactId)).thenReturn((long) ArtifactAssetService.MAX_PER_ARTIFACT);

        assertThatThrownBy(() -> service.upload(userId, artifactId, image("cat.png")))
                .isInstanceOf(ApiException.class);
    }

    @Test
    void theOwnerDownloadsAnImageAndNobodyElseDoes() throws Exception {
        AgentArtifactAsset asset = new AgentArtifactAsset();
        asset.setId(UUID.randomUUID());
        asset.setUserId(userId);
        asset.setFileName("cat.png");
        asset.setContentType("image/png");
        asset.setStoragePath(asset.getId() + ".png");
        when(assets.findByIdAndUserId(asset.getId(), userId)).thenReturn(Optional.of(asset));
        when(storage.downloadFile(bucketId, asset.getStoragePath()))
                .thenReturn(FileDownloadResponse.builder().content(AttachmentContentTest.PNG).build());

        var image = service.download(userId, asset.getId());

        assertThat(image.contentType()).isEqualTo("image/png");
        assertThat(image.content()).isEqualTo(AttachmentContentTest.PNG);
        assertThatThrownBy(() -> service.download(otherUserId, asset.getId()))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void deletingADocumentRemovesTheFilesOfItsImagesAndSurvivesAMissingOne() {
        AgentArtifactAsset first = new AgentArtifactAsset();
        first.setStoragePath("a.png");
        AgentArtifactAsset second = new AgentArtifactAsset();
        second.setStoragePath("b.png");
        when(assets.findByArtifactId(artifactId)).thenReturn(List.of(first, second));
        org.mockito.Mockito.doThrow(new ResourceNotFoundException("gone")).when(storage).deleteObject(bucketId, "a.png");

        service.deleteFilesOf(userId, artifactId);

        verify(storage).deleteObject(bucketId, "a.png");
        verify(storage).deleteObject(bucketId, "b.png");
        assertThatThrownBy(() -> service.deleteFilesOf(otherUserId, artifactId))
                .isInstanceOf(ResourceNotFoundException.class);
    }
}
