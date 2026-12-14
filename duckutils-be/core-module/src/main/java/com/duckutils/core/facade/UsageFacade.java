package com.duckutils.core.facade;

import com.duckutils.agent.dto.UsageResponse;

import java.util.UUID;

public interface UsageFacade {

    UsageResponse usage(UUID userId, String timeZone);
}
