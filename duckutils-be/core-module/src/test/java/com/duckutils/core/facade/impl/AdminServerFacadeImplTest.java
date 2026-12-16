package com.duckutils.core.facade.impl;

import com.duckutils.agent.client.AgentClaudeClient;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.core.client.OpsClient;
import com.duckutils.core.dto.admin.AdminActor;
import com.duckutils.core.service.AuditService;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

class AdminServerFacadeImplTest {

    private final AgentClaudeClient agents = mock(AgentClaudeClient.class);
    private final AuditService audit = mock(AuditService.class);
    private final AdminServerFacadeImpl facade = new AdminServerFacadeImpl(mock(OpsClient.class), agents, audit);
    private final AdminActor actor = new AdminActor(UUID.randomUUID(), "127.0.0.1", "test");

    @Test
    void aClosedAgentIsAudited() {
        facade.closeClaudeAgent(actor, "duck-chat-1");

        verify(agents).close("duck-chat-1");
        verify(audit).record(actor, "CLAUDE_AGENT_CLOSED", "claude_agent", null, null, Map.of("name", "duck-chat-1"));
    }

    @Test
    void aRefusedCloseIsNotAudited() {
        doThrow(new IllegalStateException("busy")).when(agents).close("duck-chat-1");

        assertThatThrownBy(() -> facade.closeClaudeAgent(actor, "duck-chat-1"))
                .isInstanceOf(IllegalStateException.class);
        verifyNoInteractions(audit);
    }

    @Test
    void onlyTheChatsAgentsCanBeNamed() {
        for (String name : List.of("backend", "..", "duck-chat-", "duck-chat-1/../x")) {
            assertThatThrownBy(() -> facade.closeClaudeAgent(actor, name)).isInstanceOf(ApiException.class);
        }
        verifyNoInteractions(agents, audit);
    }
}
