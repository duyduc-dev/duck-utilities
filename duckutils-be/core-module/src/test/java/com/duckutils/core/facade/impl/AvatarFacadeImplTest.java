package com.duckutils.core.facade.impl;

import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ForbiddenException;
import com.duckutils.core.facade.AuthFacade;
import com.duckutils.core.service.JwtService;
import com.duckutils.storage.dto.BucketResponse;
import com.duckutils.storage.dto.UploadObjectRequest;
import com.duckutils.storage.services.StorageService;
import com.duckutils.usermanagement.entities.User;
import com.duckutils.usermanagement.repositories.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.transaction.support.TransactionTemplate;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AvatarFacadeImplTest {

    private final UserRepository users = mock(UserRepository.class);
    private final StorageService storage = mock(StorageService.class);
    private final TransactionTemplate transaction = mock(TransactionTemplate.class);
    private final JwtService jwt = mock(JwtService.class);
    private final AvatarFacadeImpl facade =
            new AvatarFacadeImpl(users, storage, transaction, jwt, mock(AuthFacade.class));
    private final UUID bucket = UUID.randomUUID();
    private final User user = User.builder().email("a@example.invalid").build();

    @BeforeEach
    void setUp() {
        BucketResponse avatars = BucketResponse.builder().id(bucket).build();
        when(storage.getBucketByName("avatars")).thenReturn(avatars);
        when(users.findByEmailForUpdate("a@example.invalid")).thenReturn(Optional.of(user));
        doAnswer(call -> {
            call.<Consumer<Object>>getArgument(0).accept(null);
            return null;
        }).when(transaction).executeWithoutResult(any());
    }

    private byte[] upload(byte[] content) throws IOException {
        facade.upload("a@example.invalid", "own", new MockMultipartFile("file", "x", "text/html", content));
        ArgumentCaptor<byte[]> stored = ArgumentCaptor.forClass(byte[].class);
        verify(storage).uploadContent(any(UploadObjectRequest.class), stored.capture());
        return stored.getValue();
    }

    private static byte[] picture(String format) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(4, 4, BufferedImage.TYPE_INT_RGB), format, bytes);
        return bytes.toByteArray();
    }

    private static String text(byte[] bytes) {
        return new String(bytes, StandardCharsets.ISO_8859_1);
    }

    @Test
    void dropsWhatFollowsAJpegAndGivesItARandomUrl() throws IOException {
        ByteArrayOutputStream sent = new ByteArrayOutputStream();
        sent.writeBytes(picture("jpeg"));
        sent.writeBytes("SECRET-PLACE".getBytes(StandardCharsets.US_ASCII));

        byte[] stored = upload(sent.toByteArray());

        assertThat(text(stored)).doesNotContain("SECRET-PLACE");
        assertThat(ImageIO.read(new ByteArrayInputStream(stored)).getWidth()).isEqualTo(4);
        assertThat(user.getAvatarUrl()).matches("/api/v1/avatars/[0-9a-f-]{36}");
    }

    @Test
    void removesTheMetadataOfAWebp() throws IOException {
        // VP8X announcing EXIF and XMP, a picture chunk, then the two
        ByteBuffer webp = ByteBuffer.allocate(128).order(ByteOrder.LITTLE_ENDIAN);
        webp.put("RIFF".getBytes()).putInt(0).put("WEBP".getBytes());
        webp.put("VP8X".getBytes()).putInt(10).put(new byte[] {0x0C, 0, 0, 0, 3, 0, 0, 3, 0, 0});
        webp.put("VP8L".getBytes()).putInt(3).put(new byte[] {1, 2, 3, 0});
        webp.put("EXIF".getBytes()).putInt(6).put("SECRET".getBytes());
        webp.put("XMP ".getBytes()).putInt(2).put("me".getBytes());
        webp.putInt(4, webp.position() - 8);

        byte[] stored = upload(java.util.Arrays.copyOf(webp.array(), webp.position()));

        assertThat(text(stored)).contains("VP8X", "VP8L").doesNotContain("EXIF", "SECRET", "XMP ");
        assertThat(stored[20]).isZero();
        assertThat(ByteBuffer.wrap(stored).order(ByteOrder.LITTLE_ENDIAN).getInt(4)).isEqualTo(stored.length - 8);
    }

    @Test
    void refusesOtherFilesTooLargeOnesAndBrokenOnes() throws IOException {
        byte[] broken = java.util.Arrays.copyOf(picture("png"), 20);
        byte[] large = new byte[2 * 1024 * 1024 + 1];
        for (byte[] content : new byte[][] {"GIF89a......".getBytes(), "<html></html>".getBytes(), broken, large,
                "RIFF\4\0\0\0WEBPxxxx".getBytes()}) {
            assertThatThrownBy(() -> facade.upload(
                    "a@example.invalid", "own", new MockMultipartFile("file", "a.png", "image/png", content)))
                    .isInstanceOf(ApiException.class);
        }
        verify(storage, never()).uploadContent(any(), any());
    }

    @Test
    void deletesTheFileOfTheAvatarItReplacesOrRemoves() {
        user.setAvatarUrl("/api/v1/avatars/old-id");

        facade.remove("a@example.invalid", "own");

        assertThat(user.getAvatarUrl()).isNull();
        verify(storage).deleteObject(bucket, "old-id");
    }

    @Test
    void leavesAPictureFromElsewhereAlone() {
        user.setAvatarUrl("https://lh3.example/photo.png");

        facade.remove("a@example.invalid", "own");

        verify(storage, never()).deleteObject(eq(bucket), any());
    }

    @Test
    void refusesWhileImpersonating() {
        when(jwt.extractImpersonator("admin")).thenReturn(UUID.randomUUID());

        assertThatThrownBy(() -> facade.remove("a@example.invalid", "admin"))
                .isInstanceOf(ForbiddenException.class);
        assertThatThrownBy(() -> facade.upload("a@example.invalid", "admin", null))
                .isInstanceOf(ForbiddenException.class);
    }
}
