package com.duckutils.agent.services.impl;

import com.duckutils.agent.enums.AttachmentKind;
import com.duckutils.common.exceptions.ApiException;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class AttachmentContentTest {

    static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0};
    static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0};
    static final byte[] GIF = "GIF89a....".getBytes(StandardCharsets.US_ASCII);
    static final byte[] WEBP = "RIFF\0\0\0\0WEBPVP8 ".getBytes(StandardCharsets.US_ASCII);
    static final byte[] PDF = "%PDF-1.7\n".getBytes(StandardCharsets.US_ASCII);

    @Test
    void recognisesEachAllowedTypeByItsContent() {
        assertThat(AttachmentContent.inspect("a.png", PNG)).isEqualTo(
                new AttachmentContent.Detected("png", "image/png", AttachmentKind.IMAGE));
        assertThat(AttachmentContent.inspect("a.JPG", JPEG).contentType()).isEqualTo("image/jpeg");
        assertThat(AttachmentContent.inspect("a.jpeg", JPEG).extension()).isEqualTo("jpg");
        assertThat(AttachmentContent.inspect("a.gif", GIF).contentType()).isEqualTo("image/gif");
        assertThat(AttachmentContent.inspect("a.webp", WEBP).contentType()).isEqualTo("image/webp");
        assertThat(AttachmentContent.inspect("a.pdf", PDF)).isEqualTo(
                new AttachmentContent.Detected("pdf", "application/pdf", AttachmentKind.FILE));
        byte[] text = "héllo, wörld\n".getBytes(StandardCharsets.UTF_8);
        assertThat(AttachmentContent.inspect("a.txt", text).contentType()).isEqualTo("text/plain");
        assertThat(AttachmentContent.inspect("a.md", text).contentType()).isEqualTo("text/markdown");
        assertThat(AttachmentContent.inspect("a.csv", text).contentType()).isEqualTo("text/csv");
        assertThat(AttachmentContent.inspect("a.txt", text).kind()).isEqualTo(AttachmentKind.FILE);
    }

    @Test
    void rejectsAContentThatDoesNotMatchTheExtension() {
        assertThatThrownBy(() -> AttachmentContent.inspect("a.png", JPEG))
                .isInstanceOf(ApiException.class).hasMessageContaining("does not match the .png");
        assertThatThrownBy(() -> AttachmentContent.inspect("a.pdf", PNG)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> AttachmentContent.inspect("a.webp", "RIFF\0\0\0\0WAVEfmt ".getBytes(StandardCharsets.US_ASCII)))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> AttachmentContent.inspect("a.png", new byte[2])).isInstanceOf(ApiException.class);
    }

    @Test
    void rejectsBinaryOrNonUtf8TextBehindATextExtension() {
        assertThatThrownBy(() -> AttachmentContent.inspect("a.txt", PNG)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> AttachmentContent.inspect("a.csv", new byte[]{'a', (byte) 0xFF, (byte) 0xFE, 'b'}))
                .isInstanceOf(ApiException.class);
    }

    @Test
    void rejectsOtherExtensionsWhateverTheContent() {
        assertThatThrownBy(() -> AttachmentContent.inspect("a.svg", "<svg/>".getBytes(StandardCharsets.UTF_8)))
                .isInstanceOf(ApiException.class).hasMessageContaining("Allowed");
        assertThatThrownBy(() -> AttachmentContent.inspect("a.exe", PDF)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> AttachmentContent.inspect("noextension", PDF)).isInstanceOf(ApiException.class);
    }

    @Test
    void cleansTheFileName() {
        assertThat(AttachmentContent.cleanName("../../etc/passwd.txt")).isEqualTo("passwd.txt");
        assertThat(AttachmentContent.cleanName("C:\\dir\\pic.png")).isEqualTo("pic.png");
        assertThat(AttachmentContent.cleanName("a\nb.txt")).isEqualTo("ab.txt");
        assertThat(AttachmentContent.cleanName(null)).isEqualTo("file");
        assertThat(AttachmentContent.cleanName("x".repeat(300))).hasSize(255);
    }
}
