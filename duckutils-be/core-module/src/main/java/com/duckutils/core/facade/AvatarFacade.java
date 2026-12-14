package com.duckutils.core.facade;

import com.duckutils.core.dto.auth.UserResponse;
import com.duckutils.storage.dto.FileDownloadResponse;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.UUID;

/**
 * The pictures users upload of themselves. Changing one is refused when {@code accessToken} is that of an admin
 * signed in as the user.
 */
public interface AvatarFacade {

    /** PNG, JPEG or WebP (told by the content) of at most 2 MB; kept without its metadata. */
    UserResponse upload(String email, String accessToken, MultipartFile file) throws IOException;

    /** The user has no picture afterwards. */
    UserResponse remove(String email, String accessToken);

    /** An uploaded avatar, for anyone who knows its id. */
    FileDownloadResponse download(UUID id) throws IOException;
}
