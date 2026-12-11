package com.duckutils.core.controller;

import com.duckutils.agent.dto.ArtifactResponse;
import com.duckutils.agent.dto.ArtifactSummaryResponse;
import com.duckutils.agent.dto.CreateArtifactRequest;
import com.duckutils.agent.dto.SaveArtifactRequest;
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
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
    MockMvc internal;

    @BeforeEach
    void setUp() {
        AuthenticatedUser user = new AuthenticatedUser(userId, "test@example.invalid", "unused", true, List.of());
        facade = mock(ArtifactFacade.class);
        mvc = MockMvcBuilders.standaloneSetup(new ArtifactController(facade))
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
        internal = MockMvcBuilders.standaloneSetup(new ArtifactInternalController(facade))
                .setControllerAdvice(new com.duckutils.common.exceptions.GlobalExceptionHandler())
                .build();
    }

    private ArtifactResponse response() {
        return new ArtifactResponse(artifactId, ArtifactType.DOC, "Study notes", "# Notes", null, null, 1, false, null,
                Instant.parse("2026-12-11T00:00:00Z"), Instant.parse("2026-12-11T00:00:00Z"));
    }

    @Test
    void listGivesTheUsersArtifactsWithoutContent() throws Exception {
        when(facade.list(userId)).thenReturn(List.of(new ArtifactSummaryResponse(
                artifactId, ArtifactType.DOC, "Study notes", 3, true, Instant.now(), null)));

        mvc.perform(get("/api/v1/artifacts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].id").value(artifactId.toString()))
                .andExpect(jsonPath("$.data[0].type").value("doc"))
                .andExpect(jsonPath("$.data[0].contentText").doesNotExist());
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
    void anInternalCallWithoutARunIdIsRefused() throws Exception {
        internal.perform(post("/api/v1/internal/artifacts").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"type\":\"doc\",\"title\":\"T\"}"))
                .andExpect(status().isBadRequest());
        internal.perform(get("/api/v1/internal/artifacts/{id}", artifactId)).andExpect(status().isBadRequest());

        verify(facade, never()).createForRun(any(), any());
        verify(facade, never()).getForRun(any(), any());
    }
}
