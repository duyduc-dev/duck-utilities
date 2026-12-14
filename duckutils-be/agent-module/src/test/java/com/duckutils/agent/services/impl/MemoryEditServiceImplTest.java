package com.duckutils.agent.services.impl;

import com.duckutils.agent.client.ConversationAgent;
import com.duckutils.agent.dto.AgentMemory;
import com.duckutils.agent.dto.MemoryChange;
import com.duckutils.agent.dto.MemoryEditRequest;
import com.duckutils.agent.dto.MemoryEditResult;
import com.duckutils.agent.services.MemoryService;
import com.duckutils.agent.services.UsageLimitService;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.UsageLimitReachedException;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class MemoryEditServiceImplTest {

    final MemoryService memories = mock(MemoryService.class);
    final ConversationAgent agent = mock(ConversationAgent.class);
    final UsageLimitService usageLimits = mock(UsageLimitService.class);
    final MemoryEditServiceImpl service = new MemoryEditServiceImpl(memories, agent, usageLimits);
    final UUID userId = UUID.randomUUID();
    final AgentMemory memory = new AgentMemory("", true, true, false, List.of());

    @Test
    void theOperationsAreAppliedAndTheTokensCounted() {
        UUID id = UUID.randomUUID();
        Map<String, Object> add = Map.of("action", "add");
        when(memories.forReply(userId)).thenReturn(memory);
        when(agent.editMemory(userId, "remember it", "edit", memory))
                .thenReturn(new MemoryEditResult(List.of(add), 100, 20));
        when(memories.apply(userId, add, null))
                .thenReturn(new MemoryChange("add", id, null, "you", "Profile", "", "c", null, false, null));

        var response = service.edit(userId, new MemoryEditRequest("remember it", "edit"));

        assertThat(response.changes()).extracting("action", "id", "title")
                .containsExactly(org.assertj.core.groups.Tuple.tuple("add", id, "Profile"));
        verify(usageLimits).record(userId, 120);
    }

    @Test
    void anImportNeverDeletes() {
        when(memories.forReply(userId)).thenReturn(memory);
        when(agent.editMemory(userId, "text", "import", memory))
                .thenReturn(new MemoryEditResult(List.of(Map.of("action", "delete")), 1, 1));

        var response = service.edit(userId, new MemoryEditRequest("text", "import"));

        assertThat(response.changes()).extracting("action").containsExactly("rejected");
        verify(memories, never()).apply(any(), any(), any());
    }

    @Test
    void theUsageLimitAndTheInputAreCheckedBeforeTheModelIsCalled() {
        assertThatThrownBy(() -> service.edit(userId, new MemoryEditRequest("x".repeat(20_001), "edit")))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> service.edit(userId, new MemoryEditRequest("x", "other")))
                .isInstanceOf(ApiException.class);
        doThrow(new UsageLimitReachedException("used up", java.time.Instant.now())).when(usageLimits).requireAllowed(userId);
        assertThatThrownBy(() -> service.edit(userId, new MemoryEditRequest("x", "edit")))
                .isInstanceOf(UsageLimitReachedException.class);
        verifyNoInteractions(agent);
    }
}
