package com.duckutils.core.facade;

import com.duckutils.core.dto.admin.AdminActor;
import com.fasterxml.jackson.databind.JsonNode;

public interface AdminServerFacade {

    JsonNode serverHealth();

    JsonNode claudeAgents();

    void closeClaudeAgent(AdminActor actor, String name);
}
