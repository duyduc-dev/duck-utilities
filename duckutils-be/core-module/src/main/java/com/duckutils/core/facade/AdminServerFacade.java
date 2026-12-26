package com.duckutils.core.facade;

import com.fasterxml.jackson.databind.JsonNode;

public interface AdminServerFacade {

    JsonNode serverHealth();
}
