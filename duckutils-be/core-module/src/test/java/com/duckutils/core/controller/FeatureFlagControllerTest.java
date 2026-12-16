package com.duckutils.core.controller;

import com.duckutils.common.exceptions.GlobalExceptionHandler;
import com.duckutils.core.dto.featureflag.FeatureFlagResponse;
import com.duckutils.core.dto.featureflag.FeatureFlagsResponse;
import com.duckutils.core.facade.FeatureFlagFacade;
import com.duckutils.core.service.AuthenticatedUser;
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

    final UUID adminId = UUID.randomUUID();
    FeatureFlagFacade facade;
    MockMvc user;
    MockMvc internal;
    MockMvc admin;

    @BeforeEach
    void setUp() {
        facade = mock(FeatureFlagFacade.class);
        AuthenticatedUser adminUser = new AuthenticatedUser(adminId, "ann@example.com", "unused", true, List.of());
        var currentUser = new HandlerMethodArgumentResolver() {
            @Override
            public boolean supportsParameter(MethodParameter parameter) {
                return parameter.getParameterType().equals(AuthenticatedUser.class);
            }

            @Override
            public Object resolveArgument(MethodParameter parameter, ModelAndViewContainer container,
                    NativeWebRequest request, WebDataBinderFactory binder) {
                return adminUser;
            }
        };
        user = MockMvcBuilders.standaloneSetup(new FeatureFlagController(facade))
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
        internal = MockMvcBuilders.standaloneSetup(new FeatureFlagInternalController(facade))
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
        admin = MockMvcBuilders.standaloneSetup(new AdminFeatureFlagController(facade))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(currentUser)
                .build();
    }

    @Test
    void userGetsTheFlagMap() throws Exception {
        when(facade.getFlags()).thenReturn(new FeatureFlagsResponse(Map.of(
                FeatureFlagKey.HERDR_CHAT, false,
                FeatureFlagKey.BROWSER_TOOLS, true)));

        user.perform(get("/api/v1/feature-flags"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.flags.herdr_chat").value(false))
                .andExpect(jsonPath("$.data.flags.browser_tools").value(true))
                .andExpect(jsonPath("$.data.flags.length()").value(2));
    }

    @Test
    void internalGetsTheSameShape() throws Exception {
        when(facade.getFlags()).thenReturn(new FeatureFlagsResponse(Map.of(
                FeatureFlagKey.HERDR_CHAT, true,
                FeatureFlagKey.BROWSER_TOOLS, false)));

        internal.perform(get("/api/v1/internal/feature-flags"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.flags.herdr_chat").value(true))
                .andExpect(jsonPath("$.data.flags.browser_tools").value(false));
    }

    @Test
    void adminListsTheFlags() throws Exception {
        when(facade.list()).thenReturn(List.of(
                new FeatureFlagResponse(
                        FeatureFlagKey.BROWSER_TOOLS, true, "Browser tools", Instant.parse("2026-12-16T10:00:00Z"), null),
                new FeatureFlagResponse(
                        FeatureFlagKey.HERDR_CHAT, false, "Herdr route", Instant.parse("2026-12-16T10:00:00Z"), null)));

        admin.perform(get("/api/v1/admin/feature-flags"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(2))
                .andExpect(jsonPath("$.data[0].key").value("browser_tools"))
                .andExpect(jsonPath("$.data[0].enabled").value(true))
                .andExpect(jsonPath("$.data[1].key").value("herdr_chat"))
                .andExpect(jsonPath("$.data[1].enabled").value(false))
                .andExpect(jsonPath("$.data[1].description").value("Herdr route"))
                .andExpect(jsonPath("$.data[1].updatedAt").exists());
    }

    @Test
    void adminUpdatesAFlag() throws Exception {
        when(facade.setEnabled(any(), eq(FeatureFlagKey.HERDR_CHAT), eq(true))).thenReturn(new FeatureFlagResponse(
                FeatureFlagKey.HERDR_CHAT, true, "Herdr route", Instant.parse("2026-12-16T10:00:00Z"), "ann@example.com"));

        admin.perform(put("/api/v1/admin/feature-flags/herdr_chat")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enabled\": true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.enabled").value(true))
                .andExpect(jsonPath("$.data.updatedBy").value("ann@example.com"));
    }

    @Test
    void adminUpdatesTheSecondFlagByItsText() throws Exception {
        when(facade.setEnabled(any(), eq(FeatureFlagKey.BROWSER_TOOLS), eq(true))).thenReturn(new FeatureFlagResponse(
                FeatureFlagKey.BROWSER_TOOLS, true, "Browser tools", Instant.parse("2026-12-16T10:00:00Z"), "ann@example.com"));

        admin.perform(put("/api/v1/admin/feature-flags/browser_tools")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enabled\": true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.key").value("browser_tools"))
                .andExpect(jsonPath("$.data.enabled").value(true));
    }

    @Test
    void unknownKeyIsNotFound() throws Exception {
        admin.perform(put("/api/v1/admin/feature-flags/nope")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enabled\": true}"))
                .andExpect(status().isNotFound());

        verify(facade, never()).setEnabled(any(), any(), anyBoolean());
    }

    @Test
    void missingEnabledIsRejected() throws Exception {
        admin.perform(put("/api/v1/admin/feature-flags/herdr_chat")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest());

        verify(facade, never()).setEnabled(any(), any(), anyBoolean());
    }
}
