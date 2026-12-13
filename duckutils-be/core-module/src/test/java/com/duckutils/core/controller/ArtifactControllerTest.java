package com.duckutils.core.controller;

import com.duckutils.agent.dto.ArtifactConversationResponse;
import com.duckutils.agent.dto.ArtifactResponse;
import com.duckutils.agent.dto.ArtifactSummaryResponse;
import com.duckutils.agent.dto.CreateArtifactRequest;
import com.duckutils.agent.dto.RestoreArtifactRequest;
import com.duckutils.agent.dto.SaveArtifactRequest;
import com.duckutils.agent.dto.UpdateArtifactForRunRequest;
import com.duckutils.agent.dto.UpdateArtifactRequest;
import com.duckutils.agent.enums.ArtifactType;
import com.duckutils.core.facade.ArtifactFacade;
import com.duckutils.core.service.AuthenticatedUser;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ArtifactControllerTest {

    final UUID userId = UUID.randomUUID();
    final UUID artifactId = UUID.randomUUID();
    final UUID runId = UUID.randomUUID();
    ArtifactFacade facade;
    MockMvc mvc;
    MockMvc chatArtifacts;
    MockMvc internal;

    @BeforeEach
    void setUp() {
        AuthenticatedUser user = new AuthenticatedUser(userId, "test@example.invalid", "unused", true, List.of());
        facade = mock(ArtifactFacade.class);
        var currentUser = new HandlerMethodArgumentResolver() {
            @Override
            public boolean supportsParameter(MethodParameter parameter) {
                return parameter.getParameterType().equals(AuthenticatedUser.class);
            }

            @Override
            public Object resolveArgument(MethodParameter parameter, ModelAndViewContainer container,
                    NativeWebRequest request, WebDataBinderFactory binder) {
                return user;
            }
        };
        mvc = MockMvcBuilders.standaloneSetup(new ArtifactController(facade))
                .setControllerAdvice(new com.duckutils.common.exceptions.GlobalExceptionHandler())
                .setCustomArgumentResolvers(currentUser)
                .build();
        chatArtifacts = MockMvcBuilders.standaloneSetup(new ConversationArtifactController(facade))
                .setControllerAdvice(new com.duckutils.common.exceptions.GlobalExceptionHandler())
                .setCustomArgumentResolvers(currentUser)
                .build();
        internal = MockMvcBuilders.standaloneSetup(new ArtifactInternalController(facade))
                .setControllerAdvice(new com.duckutils.common.exceptions.GlobalExceptionHandler())
                .build();
    }

    @Test
    void theVersionsOfAnArtifactAreListedWithWhoWroteThemAndFromWhichChat() throws Exception {
        UUID chatId = UUID.randomUUID();
        when(facade.history(userId, artifactId)).thenReturn(List.of(
                new com.duckutils.agent.dto.ArtifactVersionResponse(
                        4, com.duckutils.agent.enums.ArtifactAuthor.ASSISTANT, Instant.now(), chatId, "Trip plan"),
                new com.duckutils.agent.dto.ArtifactVersionResponse(
                        1, com.duckutils.agent.enums.ArtifactAuthor.USER, Instant.now(), null, null)));

        mvc.perform(get("/api/v1/artifacts/{id}/versions", artifactId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].version").value(4))
                .andExpect(jsonPath("$.data[0].author").value("assistant"))
                .andExpect(jsonPath("$.data[0].conversationTitle").value("Trip plan"))
                .andExpect(jsonPath("$.data[1].author").value("user"))
                .andExpect(jsonPath("$.data[1].conversationId").doesNotExist());
    }

    @Test
    void theArtifactsOfAChatAreListedForTheCurrentUser() throws Exception {
        UUID chatId = UUID.randomUUID();
        when(facade.ofConversation(userId, chatId)).thenReturn(List.of(new ArtifactSummaryResponse(
                artifactId, ArtifactType.DOC, "Study notes", 3, false, Instant.now(), null, "# Notes", 2)));

        chatArtifacts.perform(get("/api/v1/conversations/{id}/artifacts", chatId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].id").value(artifactId.toString()))
                .andExpect(jsonPath("$.data[0].title").value("Study notes"));
    }

    private ArtifactResponse response() {
        return new ArtifactResponse(artifactId, ArtifactType.DOC, "Study notes", "# Notes", null, null, 1, false, null,
                Instant.parse("2026-12-11T00:00:00Z"), Instant.parse("2026-12-11T00:00:00Z"), null);
    }

    @Test
    void listGivesTheUsersArtifactsWithoutContent() throws Exception {
        when(facade.list(userId, null, null, null)).thenReturn(List.of(new ArtifactSummaryResponse(
                artifactId, ArtifactType.DOC, "Study notes", 3, true, Instant.now(), null, "# Notes", 2)));

        mvc.perform(get("/api/v1/artifacts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].id").value(artifactId.toString()))
                .andExpect(jsonPath("$.data[0].type").value("doc"))
                .andExpect(jsonPath("$.data[0].preview").value("# Notes"))
                .andExpect(jsonPath("$.data[0].conversationCount").value(2))
                .andExpect(jsonPath("$.data[0].contentText").doesNotExist());
    }

    @Test
    void theLibraryCanBeFilteredAndTheTypeIsReadInAnyCase() throws Exception {
        when(facade.list(userId, "notes", ArtifactType.DOC, true)).thenReturn(List.of());

        mvc.perform(get("/api/v1/artifacts").param("query", "notes").param("type", "doc").param("pinned", "true"))
                .andExpect(status().isOk());
        mvc.perform(get("/api/v1/artifacts").param("type", "DOC").param("query", "notes").param("pinned", "true"))
                .andExpect(status().isOk());
        mvc.perform(get("/api/v1/artifacts").param("type", "poster")).andExpect(status().isBadRequest());

        verify(facade, times(2)).list(userId, "notes", ArtifactType.DOC, true);
    }

    @Test
    void renamingAndPinningTakeOnlyTheFieldsGiven() throws Exception {
        when(facade.update(eq(userId), eq(artifactId), any(UpdateArtifactRequest.class))).thenReturn(
                new ArtifactSummaryResponse(artifactId, ArtifactType.DOC, "New", 1, true, Instant.now(), null, "", 0));

        mvc.perform(patch("/api/v1/artifacts/{id}", artifactId).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"pinned\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.pinned").value(true));
        mvc.perform(patch("/api/v1/artifacts/{id}", artifactId).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"" + "x".repeat(256) + "\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void deleteAndTheConversationsOfAnArtifactAreForTheCurrentUser() throws Exception {
        when(facade.conversationsOf(userId, artifactId)).thenReturn(
                List.of(new ArtifactConversationResponse(runId, "Trip plan", Instant.now())));

        mvc.perform(delete("/api/v1/artifacts/{id}", artifactId)).andExpect(status().isOk());
        mvc.perform(get("/api/v1/artifacts/{id}/conversations", artifactId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].title").value("Trip plan"));

        verify(facade).delete(userId, artifactId);
    }

    @Test
    void pageSettingsAreTakenWholeAndChecked() throws Exception {
        when(facade.updatePageSettings(eq(userId), eq(artifactId), any())).thenReturn(response());
        String valid = "{\"fontFamily\":\"times\",\"fontSize\":13,\"marginTop\":20,\"marginBottom\":0,"
                + "\"marginLeft\":2.5,\"marginRight\":60,\"pageWidth\":\"a4\",\"justify\":true,\"indent\":false}";

        mvc.perform(put("/api/v1/artifacts/{id}/page-settings", artifactId)
                        .contentType(MediaType.APPLICATION_JSON).content(valid))
                .andExpect(status().isOk());
        mvc.perform(put("/api/v1/artifacts/{id}/page-settings", artifactId)
                        .contentType(MediaType.APPLICATION_JSON).content(valid.replace("times", "app")))
                .andExpect(status().isOk());

        for (String bad : List.of(
                valid.replace("times", "comic"),
                valid.replace(":13,", ":7,"),
                valid.replace(":13,", ":33,"),
                valid.replace(":13,", ":10.5,"),
                valid.replace(":60,", ":60.5,"),
                valid.replace(":0,", ":-1,"),
                valid.replace("\"a4\"", "\"a5\""),
                valid.replace(",\"indent\":false", ""),
                "{}")) {
            mvc.perform(put("/api/v1/artifacts/{id}/page-settings", artifactId)
                            .contentType(MediaType.APPLICATION_JSON).content(bad))
                    .andExpect(status().isBadRequest());
        }
        verify(facade, times(2)).updatePageSettings(eq(userId), eq(artifactId), any()); // only the valid ones got through
    }

    @Test
    void getReturnsTheArtifactOfTheCurrentUser() throws Exception {
        when(facade.get(userId, artifactId)).thenReturn(response());

        mvc.perform(get("/api/v1/artifacts/{id}", artifactId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.contentText").value("# Notes"))
                .andExpect(jsonPath("$.data.version").value(1));
    }

    @Test
    void createTakesTheTypeInLowerCaseAndRefusesAMissingTitle() throws Exception {
        when(facade.create(eq(userId), any(CreateArtifactRequest.class))).thenReturn(response());

        mvc.perform(post("/api/v1/artifacts").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"type\":\"doc\",\"title\":\"Study notes\",\"contentText\":\"# Notes\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.title").value("Study notes"));

        mvc.perform(post("/api/v1/artifacts").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"type\":\"doc\",\"title\":\"\"}"))
                .andExpect(status().isBadRequest());
        verify(facade).create(eq(userId), any(CreateArtifactRequest.class)); // only the valid one got through
    }

    @Test
    void saveTakesBothFormsAndTheVersionTheEditorRead() throws Exception {
        when(facade.save(eq(userId), eq(artifactId), any(SaveArtifactRequest.class))).thenReturn(response());

        mvc.perform(put("/api/v1/artifacts/{id}", artifactId).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"contentText\":\"# Notes\",\"contentJson\":[{\"type\":\"p\"}],\"expectedVersion\":1}"))
                .andExpect(status().isOk());
        mvc.perform(put("/api/v1/artifacts/{id}", artifactId).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"contentText\":\"# Notes\"}"))
                .andExpect(status().isBadRequest());
        verify(facade).save(eq(userId), eq(artifactId), any(SaveArtifactRequest.class));
    }

    @Test
    void theAgentMakesAndReadsThroughTheRunNotThroughAUser() throws Exception {
        when(facade.createForRun(eq(runId), any(CreateArtifactRequest.class))).thenReturn(response());
        when(facade.getForRun(runId, artifactId)).thenReturn(response());

        internal.perform(post("/api/v1/internal/artifacts").header("X-Run-Id", runId.toString())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"type\":\"doc\",\"title\":\"Study notes\",\"contentText\":\"# Notes\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(artifactId.toString()));
        internal.perform(get("/api/v1/internal/artifacts/{id}", artifactId).header("X-Run-Id", runId.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.contentText").value("# Notes"));
    }

    @Test
    void anAssistantEditAndARestoreTakeTheirVersionAndAnEditNeedsTheRun() throws Exception {
        when(facade.updateForRun(eq(runId), eq(artifactId), any(UpdateArtifactForRunRequest.class))).thenReturn(response());
        when(facade.restore(eq(userId), eq(artifactId), any(RestoreArtifactRequest.class))).thenReturn(response());

        internal.perform(put("/api/v1/internal/artifacts/{id}", artifactId).header("X-Run-Id", runId.toString())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"contentText\":\"New\",\"basedOnVersion\":1}"))
                .andExpect(status().isOk());
        internal.perform(put("/api/v1/internal/artifacts/{id}", artifactId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"contentText\":\"New\",\"basedOnVersion\":1}"))
                .andExpect(status().isBadRequest());
        internal.perform(put("/api/v1/internal/artifacts/{id}", artifactId).header("X-Run-Id", runId.toString())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"contentText\":\"New\"}"))
                .andExpect(status().isBadRequest());

        mvc.perform(post("/api/v1/artifacts/{id}/restore", artifactId).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"version\":1,\"expectedVersion\":2}"))
                .andExpect(status().isOk());
        mvc.perform(post("/api/v1/artifacts/{id}/restore", artifactId).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"version\":1}"))
                .andExpect(status().isBadRequest());

        verify(facade, times(1)).updateForRun(eq(runId), eq(artifactId), any());
        verify(facade, times(1)).restore(eq(userId), eq(artifactId), any());
    }

    @Test
    void anInternalCallWithoutARunIdIsRefused() throws Exception {
        internal.perform(post("/api/v1/internal/artifacts").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"type\":\"doc\",\"title\":\"T\"}"))
                .andExpect(status().isBadRequest());
        internal.perform(get("/api/v1/internal/artifacts/{id}", artifactId)).andExpect(status().isBadRequest());

        verify(facade, never()).createForRun(any(), any());
        verify(facade, never()).getForRun(any(), any());
    }
}
