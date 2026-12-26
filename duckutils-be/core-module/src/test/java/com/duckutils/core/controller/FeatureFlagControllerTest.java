package com.duckutils.core.controller;

import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.GlobalExceptionHandler;
import com.duckutils.core.dto.featureflag.FeatureFlagResponse;
import com.duckutils.core.dto.featureflag.FeatureFlagUserResponse;
import com.duckutils.core.dto.featureflag.FeatureFlagsResponse;
import com.duckutils.core.facade.FeatureFlagFacade;
import com.duckutils.core.service.AuthenticatedUser;
import com.duckutils.featureflag.enums.FeatureFlagAudience;
import com.duckutils.featureflag.enums.FeatureFlagKey;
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
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The shapes and status codes. Who may call which path is SecurityConfig's rule, set by the path prefix. */
class FeatureFlagControllerTest {

    final UUID loggedInId = UUID.randomUUID();
    final UUID bobId = UUID.randomUUID();
    FeatureFlagFacade facade;
    MockMvc user;
    MockMvc internal;
    MockMvc admin;

    @BeforeEach
    void setUp() {
        facade = mock(FeatureFlagFacade.class);
        AuthenticatedUser loggedIn = new AuthenticatedUser(loggedInId, "ann@example.com", "unused", true, List.of());
        var currentUser = new HandlerMethodArgumentResolver() {
            @Override
            public boolean supportsParameter(MethodParameter parameter) {
                return parameter.getParameterType().equals(AuthenticatedUser.class);
            }

            @Override
            public Object resolveArgument(MethodParameter parameter, ModelAndViewContainer container,
                    NativeWebRequest request, WebDataBinderFactory binder) {
                return loggedIn;
            }
        };
        user = MockMvcBuilders.standaloneSetup(new FeatureFlagController(facade))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(currentUser)
                .build();
        internal = MockMvcBuilders.standaloneSetup(new FeatureFlagInternalController(facade))
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
        admin = MockMvcBuilders.standaloneSetup(new AdminFeatureFlagController(facade))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(currentUser)
                .build();
    }

    private FeatureFlagResponse flag(FeatureFlagKey key, boolean enabled, FeatureFlagAudience audience, String updatedBy) {
        return new FeatureFlagResponse(
                key,
                enabled,
                "Description",
                Instant.parse("2026-12-16T10:00:00Z"),
                updatedBy,
                audience,
                audience == FeatureFlagAudience.ALL
                        ? List.of()
                        : List.of(new FeatureFlagUserResponse(bobId, "bob@example.com", "Bob Lee")));
    }

    @Test
    void userGetsTheValuesOfTheLoggedInUser() throws Exception {
        when(facade.getFlags(loggedInId)).thenReturn(new FeatureFlagsResponse(Map.of(
                FeatureFlagKey.CLAUDE_AGENT, true,
                FeatureFlagKey.BROWSER_TOOLS, false)));

        user.perform(get("/api/v1/feature-flags"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.flags.claude_agent").value(true))
                .andExpect(jsonPath("$.data.flags.browser_tools").value(false))
                .andExpect(jsonPath("$.data.flags.length()").value(2));
    }

    @Test
    void internalWithAUserIdGetsTheValuesOfThatUser() throws Exception {
        when(facade.getFlags(bobId)).thenReturn(new FeatureFlagsResponse(Map.of(
                FeatureFlagKey.CLAUDE_AGENT, true,
                FeatureFlagKey.BROWSER_TOOLS, false)));

        internal.perform(get("/api/v1/internal/feature-flags").param("userId", bobId.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.flags.claude_agent").value(true))
                .andExpect(jsonPath("$.data.flags.browser_tools").value(false));
    }

    @Test
    void internalWithoutAUserIdAsksForAUserInNoList() throws Exception {
        when(facade.getFlags(null)).thenReturn(new FeatureFlagsResponse(Map.of(FeatureFlagKey.CLAUDE_AGENT, false)));

        internal.perform(get("/api/v1/internal/feature-flags"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.flags.claude_agent").value(false));
    }

    @Test
    void internalWithAMalformedUserIdIsABadRequest() throws Exception {
        internal.perform(get("/api/v1/internal/feature-flags").param("userId", "not-a-uuid"))
                .andExpect(status().isBadRequest());

        verify(facade, never()).getFlags(any());
    }

    @Test
    void adminListsTheFlagsWithAudienceAndUsers() throws Exception {
        when(facade.list()).thenReturn(List.of(
                flag(FeatureFlagKey.BROWSER_TOOLS, true, FeatureFlagAudience.ONLY_LISTED, "ann@example.com"),
                flag(FeatureFlagKey.CLAUDE_AGENT, false, FeatureFlagAudience.ALL, null)));

        admin.perform(get("/api/v1/admin/feature-flags"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(2))
                .andExpect(jsonPath("$.data[0].key").value("browser_tools"))
                .andExpect(jsonPath("$.data[0].enabled").value(true))
                .andExpect(jsonPath("$.data[0].audience").value("ONLY_LISTED"))
                .andExpect(jsonPath("$.data[0].users[0].id").value(bobId.toString()))
                .andExpect(jsonPath("$.data[0].users[0].email").value("bob@example.com"))
                .andExpect(jsonPath("$.data[0].users[0].name").value("Bob Lee"))
                .andExpect(jsonPath("$.data[0].updatedBy").value("ann@example.com"))
                .andExpect(jsonPath("$.data[1].key").value("claude_agent"))
                .andExpect(jsonPath("$.data[1].audience").value("ALL"))
                .andExpect(jsonPath("$.data[1].users.length()").value(0))
                .andExpect(jsonPath("$.data[1].description").value("Description"))
                .andExpect(jsonPath("$.data[1].updatedAt").exists());
    }

    @Test
    void adminReplacesAFlag() throws Exception {
        when(facade.update(any(), eq(FeatureFlagKey.CLAUDE_AGENT), eq(true), eq(FeatureFlagAudience.ONLY_LISTED), eq(Set.of(bobId))))
                .thenReturn(flag(FeatureFlagKey.CLAUDE_AGENT, true, FeatureFlagAudience.ONLY_LISTED, "ann@example.com"));

        admin.perform(put("/api/v1/admin/feature-flags/claude_agent")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enabled\": true, \"audience\": \"ONLY_LISTED\", \"userIds\": [\"" + bobId + "\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.key").value("claude_agent"))
                .andExpect(jsonPath("$.data.enabled").value(true))
                .andExpect(jsonPath("$.data.audience").value("ONLY_LISTED"))
                .andExpect(jsonPath("$.data.users[0].email").value("bob@example.com"))
                .andExpect(jsonPath("$.data.updatedBy").value("ann@example.com"));
    }

    @Test
    void adminUpdatesTheSecondFlagByItsTextWithoutUserIds() throws Exception {
        when(facade.update(any(), eq(FeatureFlagKey.BROWSER_TOOLS), eq(false), eq(FeatureFlagAudience.ALL), eq(Set.of())))
                .thenReturn(flag(FeatureFlagKey.BROWSER_TOOLS, false, FeatureFlagAudience.ALL, "ann@example.com"));

        admin.perform(put("/api/v1/admin/feature-flags/browser_tools")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enabled\": false, \"audience\": \"ALL\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.key").value("browser_tools"))
                .andExpect(jsonPath("$.data.audience").value("ALL"));
    }

    @Test
    void unknownKeyIsNotFound() throws Exception {
        admin.perform(put("/api/v1/admin/feature-flags/nope")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enabled\": true, \"audience\": \"ALL\"}"))
                .andExpect(status().isNotFound());

        verify(facade, never()).update(any(), any(), anyBoolean(), any(), any());
    }

    @Test
    void anUnknownUserIdIsABadRequest() throws Exception {
        when(facade.update(any(), eq(FeatureFlagKey.CLAUDE_AGENT), eq(true), eq(FeatureFlagAudience.ONLY_LISTED), any()))
                .thenThrow(new ApiException(ResponseStatus.BAD_REQUEST, "Some of the user ids are not users"));

        admin.perform(put("/api/v1/admin/feature-flags/claude_agent")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enabled\": true, \"audience\": \"ONLY_LISTED\", \"userIds\": [\"" + UUID.randomUUID() + "\"]}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void aMissingOrUnknownFieldIsRejected() throws Exception {
        for (String body : List.of(
                "{}",
                "{\"enabled\": true}",
                "{\"audience\": \"ALL\"}",
                "{\"enabled\": true, \"audience\": \"EVERYONE\"}",
                "{\"enabled\": true, \"audience\": \"ONLY_LISTED\", \"userIds\": [\"not-a-uuid\"]}")) {
            admin.perform(put("/api/v1/admin/feature-flags/claude_agent")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body))
                    .andExpect(status().isBadRequest());
        }

        verify(facade, never()).update(any(), any(), anyBoolean(), any(), any());
    }
}
