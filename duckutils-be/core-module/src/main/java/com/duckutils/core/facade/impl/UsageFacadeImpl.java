package com.duckutils.core.facade.impl;

import com.duckutils.agent.dto.UsageLimitsResponse;
import com.duckutils.agent.dto.UsageResponse;
import com.duckutils.agent.services.UsageLimitService;
import com.duckutils.agent.services.UsageService;
import com.duckutils.common.exceptions.ForbiddenException;
import com.duckutils.core.facade.UsageFacade;
import com.duckutils.core.service.JwtService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.UUID;

@Service
@RequiredArgsConstructor
public class UsageFacadeImpl implements UsageFacade {

    private final UsageService usageService;
    private final UsageLimitService usageLimitService;
    private final JwtService jwtService;

    @Override
    public UsageResponse usage(UUID userId, String timeZone) {
        return usageService.of(userId, timeZone);
    }

    @Override
    public UsageLimitsResponse limits(UUID userId) {
        return usageLimitService.limits(userId);
    }

    @Override
    public UsageLimitsResponse useReset(UUID userId, String accessToken, UUID resetId) {
        if (jwtService.extractImpersonator(accessToken) != null) {
            throw new ForbiddenException("Not allowed while signed in as another user");
        }
        return usageLimitService.useReset(userId, resetId);
    }
}
