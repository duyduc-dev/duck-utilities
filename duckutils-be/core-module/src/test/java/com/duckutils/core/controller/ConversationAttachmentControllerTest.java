package com.duckutils.core.controller;

import com.duckutils.agent.dto.AttachmentDownload;
import com.duckutils.agent.dto.AttachmentResponse;
import com.duckutils.agent.enums.AttachmentKind;
import com.duckutils.core.facade.ConversationFacade;
import com.duckutils.core.service.AuthenticatedUser;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;

import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ConversationAttachmentControllerTest {

    private static final String POLICY = "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:";


    final UUID userId = UUID.randomUUID();
    final UUID attachmentId = UUID.randomUUID();
    ConversationFacade facade;
    MockMvc mvc;

    @BeforeEach
    void setUp() {
        AuthenticatedUser user = new AuthenticatedUser(userId, "test@example.invalid", "unused", true, List.of());
        facade = mock(ConversationFacade.class);
        mvc = MockMvcBuilders.standaloneSetup(new ConversationController(facade))
                .setCustomArgumentResolvers(new HandlerMethodArgumentResolver() {
                    @Override
                    public boolean supportsParameter(MethodParameter parameter) {
                        return parameter.getParameterType().equals(AuthenticatedUser.class);
                    }

                    @Override
                    public Object resolveArgument(MethodParameter parameter, ModelAndViewContainer container,
                            NativeWebRequest request, WebDataBinderFactory binder) {
                        return user;
                    }
                })
                .build();
    }

    @Test
    void uploadReturnsTheAttachment() throws Exception {
        when(facade.uploadAttachment(any(), any())).thenReturn(
                new AttachmentResponse(attachmentId, "cat.png", "image/png", 4, AttachmentKind.IMAGE));

        mvc.perform(multipart("/api/v1/conversation-attachments")
                        .file(new MockMultipartFile("file", "cat.png", "image/png", new byte[]{1, 2, 3, 4})))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(attachmentId.toString()))
                .andExpect(jsonPath("$.data.fileName").value("cat.png"))
                .andExpect(jsonPath("$.data.contentType").value("image/png"))
                .andExpect(jsonPath("$.data.sizeBytes").value(4))
                .andExpect(jsonPath("$.data.kind").value("image"));
        verify(facade).uploadAttachment(any(), any());
    }

    @Test
    void anImageIsServedInlineWithItsContentType() throws Exception {
        when(facade.downloadAttachment(userId, attachmentId))
                .thenReturn(new AttachmentDownload("cat.png", "image/png", AttachmentKind.IMAGE, new byte[]{1, 2}));

        mvc.perform(get("/api/v1/conversation-attachments/{id}", attachmentId))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "image/png"))
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.startsWith("inline")))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("Content-Security-Policy", POLICY))
                .andExpect(content().bytes(new byte[]{1, 2}));
    }

    @Test
    void anSvgIsAlwaysADownloadInASandbox() throws Exception {
        byte[] svg = "<svg xmlns=\"http://www.w3.org/2000/svg\"><script>alert(1)</script></svg>".getBytes();
        // a file saved as a FILE, and a row an older version saved as an IMAGE: both must be a download
        for (AttachmentKind kind : AttachmentKind.values()) {
            when(facade.downloadAttachment(userId, attachmentId))
                    .thenReturn(new AttachmentDownload("duck.svg", "image/svg+xml", kind, svg));

            mvc.perform(get("/api/v1/conversation-attachments/{id}", attachmentId))
                    .andExpect(status().isOk())
                    .andExpect(header().string("Content-Type", "image/svg+xml"))
                    .andExpect(header().string("Content-Disposition",
                            org.hamcrest.Matchers.startsWith("attachment")))
                    .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                    .andExpect(header().string("Content-Security-Policy", POLICY))
                    .andExpect(content().bytes(svg));
        }
    }

    @Test
    void anImageThatIsNotARasterPictureIsADownloadToo() throws Exception {
        when(facade.downloadAttachment(userId, attachmentId))
                .thenReturn(new AttachmentDownload("x.html", "text/html", AttachmentKind.IMAGE, new byte[]{'<'}));

        mvc.perform(get("/api/v1/conversation-attachments/{id}", attachmentId))
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.startsWith("attachment")));
    }

    @Test
    void aDocumentIsServedAsADownload() throws Exception {
        when(facade.downloadAttachment(userId, attachmentId))
                .thenReturn(new AttachmentDownload("notes.md", "text/markdown", AttachmentKind.FILE, new byte[]{'#'}));

        mvc.perform(get("/api/v1/conversation-attachments/{id}", attachmentId))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.startsWith("attachment")));
    }

    @Test
    void deleteRemovesTheUsersUnsentAttachment() throws Exception {
        mvc.perform(delete("/api/v1/conversation-attachments/{id}", attachmentId)).andExpect(status().isOk());

        verify(facade).deleteAttachment(userId, attachmentId);
    }
}
