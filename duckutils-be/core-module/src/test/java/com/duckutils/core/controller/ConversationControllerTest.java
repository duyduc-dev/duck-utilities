package com.duckutils.core.controller;

import com.duckutils.agent.dto.ClientToolResultRequest;
import com.duckutils.agent.dto.ConversationSummaryResponse;
import com.duckutils.core.facade.ConversationFacade;
import com.duckutils.core.service.AuthenticatedUser;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.validation.beanvalidation.LocalValidatorFactoryBean;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ConversationControllerTest {

    @Test
    void patchRenamesTheAuthenticatedUsersConversation() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID conversationId = UUID.randomUUID();
        AuthenticatedUser user = new AuthenticatedUser(userId, "test@example.invalid", "unused", true, List.of());
        ConversationFacade facade = mock(ConversationFacade.class);
        when(facade.renameConversation(userId, conversationId, "Meaning of Heaasdsad"))
                .thenReturn(new ConversationSummaryResponse(conversationId, "Meaning of Heaasdsad", Instant.now()));

        MockMvc mvc = mvc(facade, user);

        mvc.perform(patch("/api/v1/conversations/{id}", conversationId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Meaning of Heaasdsad\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.title").value("Meaning of Heaasdsad"));
        verify(facade).renameConversation(userId, conversationId, "Meaning of Heaasdsad");

        mvc.perform(patch("/api/v1/conversations/{id}", conversationId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"   \"}"))
                .andExpect(status().isBadRequest());
        mvc.perform(patch("/api/v1/conversations/{id}", conversationId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"" + "x".repeat(256) + "\"}"))
                .andExpect(status().isBadRequest());
        verifyNoMoreInteractions(facade);
    }

    @Test
    void passesThePageParametersOnAndWritesTheAgreedJson() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID conversationId = UUID.randomUUID();
        UUID before = UUID.randomUUID();
        AuthenticatedUser user = new AuthenticatedUser(userId, "test@example.invalid", "unused", true, List.of());
        ConversationFacade facade = mock(ConversationFacade.class);
        when(facade.getConversation(userId, conversationId, 20)).thenReturn(
                new com.duckutils.agent.dto.ConversationResponse(conversationId, "Long", List.of(), true));
        when(facade.getConversation(userId, conversationId, null)).thenReturn(
                new com.duckutils.agent.dto.ConversationResponse(conversationId, "Long", List.of(), false));
        when(facade.olderMessages(userId, conversationId, before, null))
                .thenReturn(new com.duckutils.agent.dto.MessagePageResponse(List.of(), true));
        MockMvc mvc = mvc(facade, user);

        mvc.perform(get("/api/v1/conversations/{id}?limit=20", conversationId))
                .andExpect(jsonPath("$.data.hasMoreMessages").value(true))
                .andExpect(jsonPath("$.data.messages").isArray());
        mvc.perform(get("/api/v1/conversations/{id}", conversationId))
                .andExpect(jsonPath("$.data.hasMoreMessages").value(false));
        mvc.perform(get("/api/v1/conversations/{id}/messages?before={before}", conversationId, before))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items").isArray())
                .andExpect(jsonPath("$.data.hasMore").value(true));
        mvc.perform(get("/api/v1/conversations/{id}/messages", conversationId))
                .andExpect(status().isBadRequest());
    }

    @Test
    void theChatListPageIsNotReadAsAConversationId() throws Exception {
        UUID userId = UUID.randomUUID();
        AuthenticatedUser user = new AuthenticatedUser(userId, "test@example.invalid", "unused", true, List.of());
        ConversationFacade facade = mock(ConversationFacade.class);
        when(facade.pageConversations(userId, "ng", "abc", 5)).thenReturn(
                new com.duckutils.agent.dto.ConversationPageResponse(List.of(), null));

        mvc(facade, user).perform(get("/api/v1/conversations/page?query=ng&cursor=abc&limit=5"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items").isArray())
                .andExpect(jsonPath("$.data.nextCursor").isEmpty());
    }

    @Test
    void takesToolResultsAndRefusesBadOnesAndUnknownTools() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID conversationId = UUID.randomUUID();
        UUID messageId = UUID.randomUUID();
        AuthenticatedUser user = new AuthenticatedUser(userId, "test@example.invalid", "unused", true, List.of());
        ConversationFacade facade = mock(ConversationFacade.class);
        MockMvc mvc = mvc(facade, user);
        String path = "/api/v1/conversations/{id}/messages/{messageId}/tool-results";

        mvc.perform(post(path, conversationId, messageId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"callId\":\"c1\",\"status\":\"ok\",\"content\":\"\"}"))
                .andExpect(status().isOk());
        verify(facade).submitToolResult(userId, conversationId, messageId,
                new ClientToolResultRequest("c1", "ok", ""));

        List<String> badResults = List.of(
                "{\"status\":\"ok\",\"content\":\"\"}",
                "{\"callId\":\"c1\",\"status\":\"maybe\",\"content\":\"\"}",
                "{\"callId\":\"c1\",\"status\":\"ok\"}",
                "{\"callId\":\"c1\",\"status\":\"ok\",\"content\":\"" + "x".repeat(100_001) + "\"}");
        for (String body : badResults) {
            mvc.perform(post(path, conversationId, messageId).contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
        for (String tools : List.of("[\"shell\"]", "[null]")) {
            mvc.perform(post("/api/v1/conversations/{id}/messages", conversationId)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"content\":\"hi\",\"clientTools\":" + tools + "}"))
                    .andExpect(status().isBadRequest());
        }
        verifyNoMoreInteractions(facade);
    }

    @Test
    void takesBrowserResultsAndTheBrowserConnectedFlag() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID conversationId = UUID.randomUUID();
        UUID messageId = UUID.randomUUID();
        AuthenticatedUser user = new AuthenticatedUser(userId, "test@example.invalid", "unused", true, List.of());
        ConversationFacade facade = mock(ConversationFacade.class);
        MockMvc mvc = mvc(facade, user);
        String path = "/api/v1/conversations/{id}/messages/{messageId}/browser-result";

        mvc.perform(post(path, conversationId, messageId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"id\":\"b1\",\"ok\":true,\"text\":\"hello\",\"tabs\":[{\"id\":1}]}"))
                .andExpect(status().isOk());
        verify(facade).submitBrowserResult(userId, conversationId, messageId,
                new com.duckutils.agent.dto.BrowserResultRequest(
                        "b1", true, null, null, null, "hello", null, List.of(java.util.Map.of("id", 1))));

        // a screenshot of a few MB is taken
        mvc.perform(post(path, conversationId, messageId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"id\":\"b2\",\"ok\":true,\"image\":\"" + "A".repeat(5_000_000) + "\"}"))
                .andExpect(status().isOk());

        // no id is refused
        mvc.perform(post(path, conversationId, messageId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ok\":true}"))
                .andExpect(status().isBadRequest());

        // the flag is read from the message request
        mvc.perform(post("/api/v1/conversations/{id}/messages", conversationId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"hi\",\"browserConnected\":true}"));
        verify(facade).sendMessage(userId, conversationId,
                new com.duckutils.agent.dto.SendMessageRequest("hi", null, null, null, null, true));
    }

    @Test
    void importsChatsAndWritesTheAgreedJson() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID created = UUID.randomUUID();
        AuthenticatedUser user = new AuthenticatedUser(userId, "test@example.invalid", "unused", true, List.of());
        ConversationFacade facade = mock(ConversationFacade.class);
        when(facade.importConversations(org.mockito.ArgumentMatchers.eq(userId), org.mockito.ArgumentMatchers.any()))
                .thenReturn(new com.duckutils.agent.dto.ImportConversationsResponse(List.of(
                        com.duckutils.agent.dto.ImportResult.imported("e1", created),
                        com.duckutils.agent.dto.ImportResult.failed("e2", "message_too_long"))));
        MockMvc mvc = mvc(facade, user);
        String chat = "{\"externalId\":\"e1\",\"messages\":[]}";

        mvc.perform(post("/api/v1/conversations/import")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"source\":\"claude\",\"conversations\":[" + chat + "]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.results[0].status").value("imported"))
                .andExpect(jsonPath("$.data.results[0].conversationId").value(created.toString()))
                .andExpect(jsonPath("$.data.results[0].reason").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$.data.results[1].status").value("failed"))
                .andExpect(jsonPath("$.data.results[1].reason").value("message_too_long"));

        String tooMany = String.join(",", java.util.Collections.nCopies(21, chat));
        for (String body : List.of(
                "{\"source\":\"other\",\"conversations\":[" + chat + "]}",
                "{\"source\":\"claude\",\"conversations\":[]}",
                "{\"source\":\"claude\",\"conversations\":[" + tooMany + "]}")) {
            mvc.perform(post("/api/v1/conversations/import")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body))
                    .andExpect(status().isBadRequest());
        }
    }

    private static MockMvc mvc(ConversationFacade facade, AuthenticatedUser user) {
        LocalValidatorFactoryBean validator = new LocalValidatorFactoryBean();
        validator.afterPropertiesSet();
        return MockMvcBuilders.standaloneSetup(new ConversationController(facade))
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
                .setValidator(validator)
                .build();
    }
    @Test
    void aMessageNeedsTextOrAnAttachment() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID conversationId = UUID.randomUUID();
        UUID attachmentId = UUID.randomUUID();
        AuthenticatedUser user = new AuthenticatedUser(userId, "test@example.invalid", "unused", true, List.of());
        ConversationFacade facade = mock(ConversationFacade.class);
        MockMvc mvc = mvc(facade, user);
        String path = "/api/v1/conversations/{id}/messages";

        // both empty is refused, however the text is missing
        for (String body : List.of(
                "{\"content\":\"\"}",
                "{\"content\":\"   \"}",
                "{}",
                "{\"content\":\"\",\"attachmentIds\":[]}")) {
            mvc.perform(post(path, conversationId).contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }

        // too long is still refused, even with an attachment
        mvc.perform(post(path, conversationId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"" + "a".repeat(32001) + "\",\"attachmentIds\":[\"" + attachmentId + "\"]}"))
                .andExpect(status().isBadRequest());
        verifyNoMoreInteractions(facade);

        // an attachment alone is enough
        mvc.perform(post(path, conversationId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"\",\"attachmentIds\":[\"" + attachmentId + "\"]}"));
        verify(facade).sendMessage(userId, conversationId,
                new com.duckutils.agent.dto.SendMessageRequest("", null, List.of(attachmentId)));
    }

    @Test
    void takesTheGroupingFieldsOfABrowserResult() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID conversationId = UUID.randomUUID();
        UUID messageId = UUID.randomUUID();
        AuthenticatedUser user = new AuthenticatedUser(userId, "test@example.invalid", "unused", true, List.of());
        ConversationFacade facade = mock(ConversationFacade.class);

        mvc(facade, user).perform(post("/api/v1/conversations/{id}/messages/{messageId}/browser-result",
                        conversationId, messageId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"id\":\"b1\",\"ok\":true,\"groupId\":5,\"groupTitle\":null,"
                                + "\"tabIds\":[1,2],\"skipped\":[{\"tabId\":3,\"reason\":\"pinned\"}],"
                                + "\"tabs\":[{\"id\":1,\"windowId\":2,\"active\":true,\"groupId\":5,\"groupTitle\":\"x\"}]}"))
                .andExpect(status().isOk());

        verify(facade).submitBrowserResult(userId, conversationId, messageId,
                new com.duckutils.agent.dto.BrowserResultRequest("b1", true, null, null, null, null, null,
                        List.of(java.util.Map.of("id", 1, "windowId", 2, "active", true, "groupId", 5, "groupTitle", "x")),
                        5L, null, List.of(1L, 2L),
                        List.of(java.util.Map.of("tabId", 3, "reason", "pinned"))));
    }

}
