package com.duckutils.core.facade.impl;

import com.duckutils.agent.client.AgentClaudeClient;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.core.client.OpsClient;
import com.duckutils.core.dto.admin.AdminActor;
import com.duckutils.core.facade.AdminServerFacade;
import com.duckutils.core.service.AuditService;
import com.fasterxml.jackson.databind.JsonNode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class AdminServerFacadeImpl implements AdminServerFacade {

    /** Only the chat's own agents; nothing that could change the path of the call. */
    private static final Pattern CHAT_AGENT = Pattern.compile("duck-chat-[A-Za-z0-9._-]+");

    private final OpsClient ops;
    private final AgentClaudeClient claudeAgents;
    private final AuditService audit;

    @Override
    public JsonNode serverHealth() {
        return ops.health();
    }

    @Override
    public JsonNode claudeAgents() {
        return claudeAgents.list();
    }

    @Override
    public void closeClaudeAgent(AdminActor actor, String name) {
        if (!CHAT_AGENT.matcher(name).matches()) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, "This agent cannot be closed");
        }
        // no transaction around the call: a closed agent cannot be rolled back
        claudeAgents.close(name);
        // an agent has a name, not a UUID
        audit.record(actor, "CLAUDE_AGENT_CLOSED", "claude_agent", null, null, Map.of("name", name));
    }
}
