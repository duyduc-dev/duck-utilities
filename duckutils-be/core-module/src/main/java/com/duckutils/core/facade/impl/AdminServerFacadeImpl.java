package com.duckutils.core.facade.impl;

import com.duckutils.core.client.OpsClient;
import com.duckutils.core.facade.AdminServerFacade;
import com.fasterxml.jackson.databind.JsonNode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AdminServerFacadeImpl implements AdminServerFacade {

    private final OpsClient ops;

    @Override
    public JsonNode serverHealth() {
        return ops.health();
    }
}
