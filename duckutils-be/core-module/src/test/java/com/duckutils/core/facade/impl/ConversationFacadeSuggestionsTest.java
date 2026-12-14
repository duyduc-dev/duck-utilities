package com.duckutils.core.facade.impl;

import com.duckutils.agent.dto.ConversationMessageResponse;
import com.duckutils.agent.dto.ConversationResponse;
import com.duckutils.agent.dto.MemoryChange;
import com.duckutils.agent.entities.AgentConversationMessage;
import com.duckutils.agent.services.ConversationService;
import com.duckutils.agent.services.MemoryService;
import com.duckutils.core.service.JwtService;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ConversationFacadeSuggestionsTest {

    @Test
    void messagesCarryTheWaitingSuggestionsButNotForAnImpersonatingAdmin() {
        ConversationService conversations = mock(ConversationService.class);
        MemoryService memories = mock(MemoryService.class);
        JwtService jwt = mock(JwtService.class);
        var facade = new ConversationFacadeImpl(conversations, null, null, null, jwt, memories);
        UUID user = UUID.randomUUID();
        UUID id = UUID.randomUUID();
        AgentConversationMessage message = new AgentConversationMessage();
        message.setId(UUID.randomUUID());
        when(conversations.get(user, id, null)).thenReturn(new ConversationResponse(
                id, "c", List.of(ConversationMessageResponse.from(message)), false));
        var waiting = new MemoryChange(
                "add", UUID.randomUUID(), UUID.randomUUID(), "you", "t", "", "c", null, true, null);
        when(memories.suggestionsOfMessages(any(), any())).thenReturn(Map.of(message.getId(), List.of(waiting)));
        when(jwt.extractImpersonator("admin")).thenReturn(UUID.randomUUID());

        assertThat(facade.getConversation(user, "own", id, null).messages().get(0).memorySuggestions())
                .containsExactly(waiting);
        assertThat(facade.getConversation(user, "admin", id, null).messages().get(0).memorySuggestions()).isEmpty();
    }
}
