package com.duckutils.core.facade.impl;

import com.duckutils.common.Avatars;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ForbiddenException;
import com.duckutils.common.exceptions.ResourceAlreadyExistsException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.duckutils.core.dto.auth.UserResponse;
import com.duckutils.core.facade.AuthFacade;
import com.duckutils.core.facade.AvatarFacade;
import com.duckutils.core.service.JwtService;
import com.duckutils.storage.dto.CreateBucketRequest;
import com.duckutils.storage.dto.FileDownloadResponse;
import com.duckutils.storage.dto.UploadObjectRequest;
import com.duckutils.storage.services.StorageService;
import com.duckutils.usermanagement.entities.User;
import com.duckutils.usermanagement.repositories.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.ImageOutputStream;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Iterator;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class AvatarFacadeImpl implements AvatarFacade {

    private static final int MAX_BYTES = 2 * 1024 * 1024;
    /** A small file can unpack into a huge picture, so the size is read before the pixels are. */
    private static final int MAX_SIDE_PIXELS = 4096;
    private static final byte[] PNG_MAGIC = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A};
    private static final byte[] JPEG_MAGIC = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF};
    /** The parts of a WebP file that make the picture; EXIF, XMP and anything unknown are left out. */
    private static final Set<String> WEBP_PICTURE_CHUNKS =
            Set.of("VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF", "ICCP");

    private final UserRepository users;
    private final StorageService storage;
    private final TransactionTemplate transaction;
    private final JwtService jwtService;
    private final AuthFacade authFacade;

    @Override
    public UserResponse upload(String email, String accessToken, MultipartFile file) throws IOException {
        requireOwnSession(accessToken);
        if (file == null || file.isEmpty()) {
            throw badRequest("file: is empty");
        }
        if (file.getSize() > MAX_BYTES) {
            throw badRequest("file: larger than 2 MB");
        }
        byte[] sent = file.getBytes();

        // what the file is comes from its content, never from its name or declared type
        boolean isPng = sent.length > PNG_MAGIC.length
                && Arrays.equals(sent, 0, PNG_MAGIC.length, PNG_MAGIC, 0, PNG_MAGIC.length);
        boolean isJpeg = sent.length > JPEG_MAGIC.length
                && Arrays.equals(sent, 0, JPEG_MAGIC.length, JPEG_MAGIC, 0, JPEG_MAGIC.length);
        boolean isWebp = sent.length > 12
                && new String(sent, 0, 4, StandardCharsets.US_ASCII).equals("RIFF")
                && new String(sent, 8, 4, StandardCharsets.US_ASCII).equals("WEBP");

        byte[] clean;
        String contentType;
        if (isPng || isJpeg) {
            // decoding and encoding again keeps the pixels only
            String format = isPng ? "png" : "jpeg";
            contentType = "image/" + format;
            ByteArrayOutputStream encoded = new ByteArrayOutputStream();
            try (ImageInputStream input = ImageIO.createImageInputStream(new ByteArrayInputStream(sent))) {
                Iterator<ImageReader> readers = ImageIO.getImageReaders(input);
                if (!readers.hasNext()) {
                    throw badRequest("file: not a readable image");
                }
                ImageReader reader = readers.next();
                reader.setInput(input);
                if (reader.getWidth(0) > MAX_SIDE_PIXELS || reader.getHeight(0) > MAX_SIDE_PIXELS) {
                    throw badRequest("file: larger than " + MAX_SIDE_PIXELS + " pixels on a side");
                }
                BufferedImage picture = reader.read(0);
                reader.dispose();

                ImageWriter writer = ImageIO.getImageWritersByFormatName(format).next();
                ImageWriteParam settings = writer.getDefaultWriteParam();
                if (isJpeg) {
                    settings.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
                    settings.setCompressionQuality(0.9f);
                }
                try (ImageOutputStream output = ImageIO.createImageOutputStream(encoded)) {
                    writer.setOutput(output);
                    writer.write(null, new IIOImage(picture, null, null), settings);
                } finally {
                    writer.dispose();
                }
            } catch (IOException | IllegalArgumentException e) {
                throw badRequest("file: not a readable image");
            }
            clean = encoded.toByteArray();
        } else if (isWebp) {
            // Java cannot encode WebP, so the file is copied chunk by chunk without its metadata
            contentType = "image/webp";
            ByteBuffer chunks = ByteBuffer.wrap(sent).order(ByteOrder.LITTLE_ENDIAN);
            long declaredEnd = 8 + Integer.toUnsignedLong(chunks.getInt(4));
            if (declaredEnd > sent.length) {
                throw badRequest("file: not a readable image");
            }

            ByteArrayOutputStream kept = new ByteArrayOutputStream();
            kept.writeBytes(Arrays.copyOf(sent, 12));
            boolean hasPicture = false;
            int position = 12;
            while (position + 8 <= declaredEnd) {
                String name = new String(sent, position, 4, StandardCharsets.US_ASCII);
                long size = Integer.toUnsignedLong(chunks.getInt(position + 4));
                long next = position + 8 + size + (size % 2); // chunks start on even bytes
                if (position + 8 + size > declaredEnd) {
                    throw badRequest("file: not a readable image");
                }

                if (WEBP_PICTURE_CHUNKS.contains(name)) {
                    byte[] chunk = Arrays.copyOfRange(sent, position, (int) Math.min(next, sent.length));
                    if (name.equals("VP8X") && size > 0) {
                        chunk[8] &= ~(0x08 | 0x04); // the flags that announce EXIF and XMP
                    }
                    kept.writeBytes(chunk);
                    hasPicture |= name.equals("VP8 ") || name.equals("VP8L") || name.equals("ANMF");
                }
                position = (int) Math.min(next, declaredEnd);
            }
            if (!hasPicture) {
                throw badRequest("file: not a readable image");
            }
            clean = kept.toByteArray();
            ByteBuffer.wrap(clean).order(ByteOrder.LITTLE_ENDIAN).putInt(4, clean.length - 8);
        } else {
            throw badRequest("file: must be a PNG, JPEG or WebP image");
        }

        // the bucket is made the first time
        UUID bucket;
        try {
            bucket = storage.getBucketByName(Avatars.BUCKET).getId();
        } catch (ResourceNotFoundException missing) {
            try {
                bucket = storage.createBucket(CreateBucketRequest.builder()
                        .name(Avatars.BUCKET)
                        .build()).getId();
            } catch (ResourceAlreadyExistsException | DataIntegrityViolationException createdMeanwhile) {
                bucket = storage.getBucketByName(Avatars.BUCKET).getId();
            }
        }

        // the id is the only thing that protects the picture, so it is a random one
        String id = UUID.randomUUID().toString();
        UploadObjectRequest upload = UploadObjectRequest.builder()
                .bucketId(bucket)
                .path(id)
                .originalFilename("avatar")
                .contentType(contentType)
                .sizeBytes((long) clean.length)
                .build();
        storage.uploadContent(upload, clean);

        replaceAvatar(email, Avatars.URL_PREFIX + id);
        return authFacade.getUser(email);
    }

    @Override
    public UserResponse remove(String email, String accessToken) {
        requireOwnSession(accessToken);
        replaceAvatar(email, null);
        return authFacade.getUser(email);
    }

    @Override
    public FileDownloadResponse download(UUID id) throws IOException {
        // only ever from the avatar bucket: no other file can be asked for here
        UUID bucket = storage.getBucketByName(Avatars.BUCKET).getId();
        return storage.downloadFile(bucket, id.toString());
    }

    private void requireOwnSession(String accessToken) {
        if (jwtService.extractImpersonator(accessToken) != null) {
            throw new ForbiddenException("Not allowed while signed in as another user");
        }
    }

    /** Saves the new avatar URL, then deletes the file of the old one if it was an uploaded one. */
    private void replaceAvatar(String email, String url) {
        String[] old = new String[1];
        transaction.executeWithoutResult(status -> {
            User user = users.findByEmailForUpdate(email)
                    .orElseThrow(() -> new ResourceNotFoundException(ResponseStatus.USER_NOT_FOUND));
            old[0] = user.getAvatarUrl();
            user.setAvatarUrl(url);
        });

        boolean wasUploaded = old[0] != null && old[0].startsWith(Avatars.URL_PREFIX);
        if (wasUploaded) {
            try {
                UUID bucket = storage.getBucketByName(Avatars.BUCKET).getId();
                storage.deleteObject(bucket, old[0].substring(Avatars.URL_PREFIX.length()));
            } catch (RuntimeException e) {
                // the change is made; a file left behind must not fail it
                log.warn("Could not delete an old avatar: {}", e.getMessage());
            }
        }
    }

    private static ApiException badRequest(String message) {
        return new ApiException(ResponseStatus.BAD_REQUEST, message);
    }
}
