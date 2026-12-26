package com.duckutils.agent.services.impl;

import com.duckutils.agent.config.ConversationProperties;
import com.duckutils.agent.dto.AttachmentDownload;
import com.duckutils.agent.dto.AttachmentResponse;
import com.duckutils.agent.dto.AttachmentView;
import com.duckutils.agent.entities.AgentConversationAttachment;
import com.duckutils.agent.enums.AttachmentKind;
import com.duckutils.agent.repositories.AgentConversationAttachmentRepository;
import com.duckutils.agent.services.ConversationAttachmentService;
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

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ConversationAttachmentServiceImplTest {

    @Mock AgentConversationAttachmentRepository attachments;
    @Mock StorageService storage;

    ConversationProperties properties = new ConversationProperties();
    ConversationAttachmentServiceImpl service;

    final UUID userId = UUID.randomUUID();
    final UUID otherUserId = UUID.randomUUID();
    final UUID bucketId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        when(storage.getBucketByName(ConversationAttachmentService.BUCKET))
                .thenReturn(BucketResponse.builder().id(bucketId).name(ConversationAttachmentService.BUCKET).build());
        when(attachments.saveAndFlush(any(AgentConversationAttachment.class))).thenAnswer(call -> call.getArgument(0));
        service = new ConversationAttachmentServiceImpl(attachments, storage,
                new TransactionTemplate(mock(PlatformTransactionManager.class)), properties);
    }

    private AgentConversationAttachment row(UUID owner, UUID messageId) {
        AgentConversationAttachment row = new AgentConversationAttachment();
        row.setId(UUID.randomUUID());
        row.setUserId(owner);
        row.setMessageId(messageId);
        row.setFileName(row.getId() + "-name.png");
        row.setContentType("image/png");
        row.setSizeBytes(10);
        row.setStoragePath(row.getId() + ".png");
        row.setKind(AttachmentKind.IMAGE);
        row.setCreatedAt(Instant.now());
        return row;
    }

    // upload

    @Test
    void uploadStoresTheBytesInTheBucketAndKeepsTheMetadataOnTheRow() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "../cat.PNG", "application/octet-stream",
                AttachmentContentTest.PNG);

        AttachmentResponse response = service.upload(userId, file);

        assertThat(response.fileName()).isEqualTo("cat.PNG");
        assertThat(response.contentType()).isEqualTo("image/png"); // from the content, not the request
        assertThat(response.kind()).isEqualTo(AttachmentKind.IMAGE);
        assertThat(response.sizeBytes()).isEqualTo(AttachmentContentTest.PNG.length);
        var upload = ArgumentCaptor.forClass(UploadObjectRequest.class);
        verify(storage).uploadObject(upload.capture(), eq(file));
        assertThat(upload.getValue().getBucketId()).isEqualTo(bucketId);
        assertThat(upload.getValue().getPath()).isEqualTo(response.id() + ".png");
        var saved = ArgumentCaptor.forClass(AgentConversationAttachment.class);
        verify(attachments).saveAndFlush(saved.capture());
        AgentConversationAttachment row = saved.getValue();
        assertThat(row.getId()).isEqualTo(response.id());
        assertThat(row.getUserId()).isEqualTo(userId);
        assertThat(row.getMessageId()).isNull();
        assertThat(row.getStoragePath()).isEqualTo(response.id() + ".png");
        assertThat(row.getFileName()).isEqualTo("cat.PNG");
        assertThat(row.getContentType()).isEqualTo("image/png");
        assertThat(row.getSizeBytes()).isEqualTo(AttachmentContentTest.PNG.length);
        assertThat(row.getKind()).isEqualTo(AttachmentKind.IMAGE);
    }

    @Test
    void uploadCreatesTheBucketWhenItIsMissing() throws Exception {
        when(storage.getBucketByName(ConversationAttachmentService.BUCKET)).thenThrow(new ResourceNotFoundException("no"));
        when(storage.createBucket(any())).thenReturn(BucketResponse.builder().id(bucketId).build());

        service.upload(userId, new MockMultipartFile("file", "a.pdf", "application/pdf", AttachmentContentTest.PDF));

        verify(storage).createBucket(any());
    }

    @Test
    void uploadRejectsEmptyOversizeAndWrongFilesBeforeStoringAnything() throws Exception {
        assertThatThrownBy(() -> service.upload(userId, new MockMultipartFile("file", "a.png", "image/png", new byte[0])))
                .isInstanceOf(ApiException.class).hasMessageContaining("empty");
        byte[] big = new byte[(int) ConversationAttachmentService.MAX_BYTES + 1];
        System.arraycopy(AttachmentContentTest.PNG, 0, big, 0, AttachmentContentTest.PNG.length);
        assertThatThrownBy(() -> service.upload(userId, new MockMultipartFile("file", "a.png", "image/png", big)))
                .isInstanceOf(ApiException.class).hasMessageContaining("10 MB");
        assertThatThrownBy(() -> service.upload(userId,
                new MockMultipartFile("file", "a.png", "image/png", AttachmentContentTest.PDF)))
                .isInstanceOf(ApiException.class).hasMessageContaining("does not match");
        assertThatThrownBy(() -> service.upload(userId,
                new MockMultipartFile("file", "a.exe", "application/pdf", AttachmentContentTest.PDF)))
                .isInstanceOf(ApiException.class).hasMessageContaining("Allowed");

        verify(storage, never()).uploadObject(any(), any());
        verify(attachments, never()).saveAndFlush(any(AgentConversationAttachment.class));
    }

    @Test
    void addGeneratedAttachesAFileOfTheAgentToTheReply() {
        UUID messageId = UUID.randomUUID();
        String path = "df722dd207a94e70b05743fc72782f9f_76b36f35-4331-4746-b1b2-46bd959c5d96.pdf"; // the agent adds the run id
        when(storage.getObject(bucketId, path))
                .thenReturn(com.duckutils.storage.dto.ObjectResponse.builder().sizeBytes(2048L).build());

        AttachmentResponse made = service.addGenerated(
                userId, messageId, "paper (vi).pdf", path, "application/pdf").info();

        var saved = ArgumentCaptor.forClass(AgentConversationAttachment.class);
        verify(attachments).saveAndFlush(saved.capture());
        assertThat(saved.getValue().getMessageId()).isEqualTo(messageId);
        assertThat(saved.getValue().getUserId()).isEqualTo(userId);
        assertThat(saved.getValue().getStoragePath()).isEqualTo(path);
        assertThat(made.fileName()).isEqualTo("paper (vi).pdf");
        assertThat(made.sizeBytes()).isEqualTo(2048L);
    }

    @Test
    void addGeneratedKeepsAPictureOfTheAgentAsAnImage() {
        String path = "76b36f35-4331-4746-b1b2-46bd959c5d96.jpg";
        when(storage.getObject(bucketId, path))
                .thenReturn(com.duckutils.storage.dto.ObjectResponse.builder().sizeBytes(80000L).build());

        AttachmentResponse made = service.addGenerated(
                userId, UUID.randomUUID(), "red-duck.jpg", path, "image/jpeg").info();

        assertThat(made.kind()).isEqualTo(com.duckutils.agent.enums.AttachmentKind.IMAGE);
    }

    @Test
    void addGeneratedKeepsTheSvgSourceAsAFileNotAnImage() {
        String path = "76b36f35-4331-4746-b1b2-46bd959c5d96.svg";
        when(storage.getObject(bucketId, path))
                .thenReturn(com.duckutils.storage.dto.ObjectResponse.builder().sizeBytes(900L).build());

        // the PNG next to it keeps working: it is still an image
        String pngPath = "76b36f35-4331-4746-b1b2-46bd959c5d96.png";
        when(storage.getObject(bucketId, pngPath))
                .thenReturn(com.duckutils.storage.dto.ObjectResponse.builder().sizeBytes(4000L).build());

        AttachmentResponse svg = service.addGenerated(
                userId, UUID.randomUUID(), "duck.svg", path, "image/svg+xml; charset=UTF-8").info();
        AttachmentResponse png = service.addGenerated(
                userId, UUID.randomUUID(), "duck.png", pngPath, "image/png").info();

        assertThat(svg.kind()).isEqualTo(com.duckutils.agent.enums.AttachmentKind.FILE);
        assertThat(svg.contentType()).isEqualTo("image/svg+xml");
        assertThat(png.kind()).isEqualTo(com.duckutils.agent.enums.AttachmentKind.IMAGE);
        assertThat(png.contentType()).isEqualTo("image/png");
    }

    @Test
    void addGeneratedStoresAContentTypeThatIsNotATypeAsABinaryDownload() {
        String path = "76b36f35-4331-4746-b1b2-46bd959c5d96.bin";
        when(storage.getObject(bucketId, path))
                .thenReturn(com.duckutils.storage.dto.ObjectResponse.builder().sizeBytes(10L).build());

        for (String type : new String[]{"null", "text/html, x", "", null}) {
            AttachmentResponse made = service.addGenerated(userId, UUID.randomUUID(), "a.bin", path, type).info();

            assertThat(made.contentType()).isEqualTo("application/octet-stream");
            assertThat(made.kind()).isEqualTo(com.duckutils.agent.enums.AttachmentKind.FILE);
        }
    }

    @Test
    void anSvgCannotBeUploadedByAUser() throws Exception {
        MockMultipartFile svg = new MockMultipartFile(
                "file", "duck.svg", "image/svg+xml", "<svg xmlns=\"http://www.w3.org/2000/svg\"/>".getBytes());

        assertThatThrownBy(() -> service.upload(userId, svg))
                .isInstanceOf(ApiException.class).hasMessageContaining("Allowed");
        verify(attachments, never()).saveAndFlush(any(AgentConversationAttachment.class));
    }

    @Test
    void addGeneratedRefusesAPathThatIsNotAPlainFileName() {
        for (String path : new String[]{"../secret.pdf", "folder/a.pdf", "", "a.pdf/../b", null}) {
            assertThatThrownBy(() -> service.addGenerated(userId, UUID.randomUUID(), "a.pdf", path, "application/pdf"))
                    .isInstanceOf(ApiException.class);
        }

        verify(attachments, never()).saveAndFlush(any(AgentConversationAttachment.class));
    }

    @Test
    void uploadAcceptsAFileOfExactlyTheLimit() throws Exception {
        byte[] exact = new byte[(int) ConversationAttachmentService.MAX_BYTES];
        java.util.Arrays.fill(exact, (byte) 'a');

        AttachmentResponse response = service.upload(userId, new MockMultipartFile("file", "big.txt", "text/plain", exact));

        assertThat(response.sizeBytes()).isEqualTo(ConversationAttachmentService.MAX_BYTES);
    }

    // download and delete: ownership

    @Test
    void downloadReadsTheBytesByStoragePathForTheOwnerOnly() throws Exception {
        AgentConversationAttachment mine = row(userId, null);
        when(attachments.findByIdAndUserId(mine.getId(), userId)).thenReturn(Optional.of(mine));
        when(storage.downloadFile(bucketId, mine.getStoragePath()))
                .thenReturn(FileDownloadResponse.builder().content(new byte[]{1, 2}).build());

        AttachmentDownload download = service.download(userId, mine.getId());

        assertThat(download.contentType()).isEqualTo("image/png");
        assertThat(download.fileName()).isEqualTo(mine.getFileName());
        assertThat(download.kind()).isEqualTo(AttachmentKind.IMAGE);
        assertThat(download.content()).containsExactly(1, 2);
        assertThatThrownBy(() -> service.download(otherUserId, mine.getId())).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void deleteRemovesAnUnsentAttachmentAndItsFile() {
        AgentConversationAttachment unsent = row(userId, null);
        when(attachments.findByIdAndUserId(unsent.getId(), userId)).thenReturn(Optional.of(unsent));

        service.deleteUnsent(userId, unsent.getId());

        verify(storage).deleteObject(bucketId, unsent.getStoragePath());
        verify(attachments).delete(unsent);
    }

    @Test
    void deleteStillRemovesTheRowWhenTheFileIsAlreadyGone() {
        AgentConversationAttachment unsent = row(userId, null);
        when(attachments.findByIdAndUserId(unsent.getId(), userId)).thenReturn(Optional.of(unsent));
        org.mockito.Mockito.doThrow(new ResourceNotFoundException("gone")).when(storage)
                .deleteObject(bucketId, unsent.getStoragePath());

        service.deleteUnsent(userId, unsent.getId());

        verify(attachments).delete(unsent);
    }

    @Test
    void deleteRefusesASentAttachmentAndAnotherUsersAttachment() {
        AgentConversationAttachment sent = row(userId, UUID.randomUUID());
        when(attachments.findByIdAndUserId(sent.getId(), userId)).thenReturn(Optional.of(sent));

        assertThatThrownBy(() -> service.deleteUnsent(userId, sent.getId())).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> service.deleteUnsent(otherUserId, sent.getId()))
                .isInstanceOf(ResourceNotFoundException.class);
        verify(attachments, never()).delete(any());
        verify(storage, never()).deleteObject(any(), any());
    }

    // link

    @Test
    void linkSetsThePositionInTheOrderGivenAndReturnsTheViews() {
        UUID messageId = UUID.randomUUID();
        AgentConversationAttachment rowB = row(userId, messageId);
        rowB.setPosition(0);
        AgentConversationAttachment rowA = row(userId, messageId);
        rowA.setPosition(1);
        when(attachments.link(any(), eq(userId), eq(messageId), anyInt())).thenReturn(1);
        when(attachments.findByMessageIdInOrderByMessageIdAscPositionAsc(List.of(messageId)))
                .thenReturn(List.of(rowB, rowA));

        List<AttachmentView> views = service.link(userId, messageId, List.of(rowB.getId(), rowA.getId()));

        verify(attachments).link(rowB.getId(), userId, messageId, 0);
        verify(attachments).link(rowA.getId(), userId, messageId, 1);
        assertThat(views).extracting(view -> view.info().id()).containsExactly(rowB.getId(), rowA.getId());
        assertThat(views.get(0).info().fileName()).isEqualTo(rowB.getFileName());
        assertThat(views.get(0).forAgent().bucket()).isEqualTo("chat-attachments");
        assertThat(views.get(0).forAgent().path()).isEqualTo(rowB.getStoragePath());
        assertThat(views.get(0).forAgent().fileName()).isEqualTo(rowB.getFileName());
        assertThat(views.get(0).forAgent().contentType()).isEqualTo("image/png");
        assertThat(views.get(0).forAgent().kind()).isEqualTo(AttachmentKind.IMAGE);
    }

    @Test
    void linkWithNothingGivenDoesNothing() {
        assertThat(service.link(userId, UUID.randomUUID(), null)).isEmpty();
        assertThat(service.link(userId, UUID.randomUUID(), List.of())).isEmpty();
        verify(attachments, never()).link(any(), any(), any(), anyInt());
    }

    @Test
    void linkAllowsFiveAndRefusesSixOrDuplicates() {
        UUID messageId = UUID.randomUUID();
        when(attachments.link(any(), any(), any(), anyInt())).thenReturn(1);
        List<UUID> five = java.util.stream.Stream.generate(UUID::randomUUID).limit(5).toList();
        service.link(userId, messageId, five);
        verify(attachments, org.mockito.Mockito.times(5)).link(any(), eq(userId), eq(messageId), anyInt());

        List<UUID> six = java.util.stream.Stream.generate(UUID::randomUUID).limit(6).toList();
        assertThatThrownBy(() -> service.link(userId, messageId, six))
                .isInstanceOf(ApiException.class).hasMessageContaining("at most 5");
        UUID same = UUID.randomUUID();
        assertThatThrownBy(() -> service.link(userId, messageId, List.of(same, same)))
                .isInstanceOf(ApiException.class).hasMessageContaining("twice");
    }

    @Test
    void linkRefusesAnotherUsersAttachmentAsNotFoundAndASentOneAsBadRequest() {
        UUID messageId = UUID.randomUUID();
        UUID foreign = UUID.randomUUID();
        UUID sent = UUID.randomUUID();
        when(attachments.link(any(), any(), any(), anyInt())).thenReturn(0);
        when(attachments.findByIdAndUserId(foreign, userId)).thenReturn(Optional.empty());
        when(attachments.findByIdAndUserId(sent, userId)).thenReturn(Optional.of(row(userId, UUID.randomUUID())));

        assertThatThrownBy(() -> service.link(userId, messageId, List.of(foreign)))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.link(userId, messageId, List.of(sent)))
                .isInstanceOf(ApiException.class).isNotInstanceOf(ResourceNotFoundException.class)
                .hasMessageContaining("already sent");
    }

    // ofMessages

    @Test
    void ofMessagesGroupsTheRowsByMessage() throws Exception {
        UUID m1 = UUID.randomUUID();
        UUID m2 = UUID.randomUUID();
        AgentConversationAttachment a = row(userId, m1);
        AgentConversationAttachment b = row(userId, m2);
        when(attachments.findByMessageIdInOrderByMessageIdAscPositionAsc(List.of(m1, m2))).thenReturn(List.of(a, b));

        Map<UUID, List<AttachmentView>> byMessage = service.ofMessages(List.of(m1, m2));

        assertThat(byMessage).containsOnlyKeys(m1, m2);
        assertThat(byMessage.get(m1).get(0).info().id()).isEqualTo(a.getId());
        assertThat(service.ofMessages(List.of())).isEmpty();
        verify(storage, never()).downloadFile(any(), any());
    }

    // cleanup

    @Test
    void cleanUpRemovesOldUnsentAttachmentsAndFilesNoRowNames() {
        AgentConversationAttachment stale = row(userId, null);
        when(attachments.findByMessageIdIsNullAndCreatedAtBefore(any())).thenReturn(List.of(stale));
        when(attachments.findUnreferencedPaths(eq(bucketId), any())).thenReturn(List.of("orphan.png"));

        int removed = service.cleanUp();

        assertThat(removed).isEqualTo(2);
        verify(storage).deleteObject(bucketId, stale.getStoragePath());
        verify(attachments).delete(stale);
        verify(storage).deleteObject(bucketId, "orphan.png");
        var cutoff = ArgumentCaptor.forClass(Instant.class);
        verify(attachments).findByMessageIdIsNullAndCreatedAtBefore(cutoff.capture());
        assertThat(cutoff.getValue()).isBefore(Instant.now().minusSeconds(23 * 3600));
        assertThat(cutoff.getValue()).isAfter(Instant.now().minusSeconds(25 * 3600));
        var orphanCutoff = ArgumentCaptor.forClass(Instant.class);
        verify(attachments).findUnreferencedPaths(eq(bucketId), orphanCutoff.capture());
        assertThat(orphanCutoff.getValue()).isBefore(Instant.now().minusSeconds(9 * 60));
    }

    @Test
    void cleanUpKeepsGoingWhenOneFileCannotBeRemoved() {
        AgentConversationAttachment first = row(userId, null);
        AgentConversationAttachment second = row(userId, null);
        when(attachments.findByMessageIdIsNullAndCreatedAtBefore(any())).thenReturn(List.of(first, second));
        org.mockito.Mockito.doThrow(new RuntimeException("disk")).when(storage)
                .deleteObject(bucketId, first.getStoragePath());

        assertThat(service.cleanUp()).isEqualTo(1);
        verify(attachments, never()).delete(first);
        verify(attachments).delete(second);
    }

    @Test
    void cleanUpSkipsAnOrphanFileThatIsAlreadyGone() {
        when(attachments.findUnreferencedPaths(eq(bucketId), any())).thenReturn(List.of("a.png", "b.png"));
        org.mockito.Mockito.doThrow(new ResourceNotFoundException("gone")).when(storage).deleteObject(bucketId, "a.png");

        assertThat(service.cleanUp()).isEqualTo(1);
        verify(storage).deleteObject(bucketId, "b.png");
    }
}
