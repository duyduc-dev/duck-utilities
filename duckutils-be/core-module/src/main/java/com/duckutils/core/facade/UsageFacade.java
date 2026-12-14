package com.duckutils.core.facade;

import com.duckutils.agent.dto.UsageLimitsResponse;
import com.duckutils.agent.dto.UsageResponse;

import java.util.UUID;

public interface UsageFacade {

    UsageResponse usage(UUID userId, String timeZone);

    UsageLimitsResponse limits(UUID userId);

    /** Refused when {@code accessToken} is that of an admin signed in as the user. */
    UsageLimitsResponse useReset(UUID userId, String accessToken, UUID resetId);
}
