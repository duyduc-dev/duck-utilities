package com.duckutils.core.facade.impl;

import com.duckutils.agent.dto.UsageResponse;
import com.duckutils.agent.services.UsageService;
import com.duckutils.core.facade.UsageFacade;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.UUID;

@Service
@RequiredArgsConstructor
public class UsageFacadeImpl implements UsageFacade {

    private final UsageService usageService;

    @Override
    public UsageResponse usage(UUID userId, String timeZone) {
        return usageService.of(userId, timeZone);
    }
}
