package com.duckutils.agent.services;

import com.duckutils.agent.dto.UsageResponse;

import java.util.UUID;

public interface UsageService {

    /**
     * The activity of the user today, in the last 7 days and in the last 30 days, both including today, with days
     * as they are in {@code timeZone} (an IANA name; UTC when it is missing or unknown).
     */
    UsageResponse of(UUID userId, String timeZone);
}
