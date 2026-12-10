package com.duckutils.core.controller;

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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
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

        LocalValidatorFactoryBean validator = new LocalValidatorFactoryBean();
        validator.afterPropertiesSet();
        MockMvc mvc = MockMvcBuilders.standaloneSetup(new ConversationController(facade))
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
}
