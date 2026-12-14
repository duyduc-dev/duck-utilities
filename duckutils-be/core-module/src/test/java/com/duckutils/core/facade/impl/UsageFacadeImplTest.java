package com.duckutils.core.facade.impl;

import com.duckutils.agent.services.UsageLimitService;
import com.duckutils.agent.services.UsageService;
import com.duckutils.common.exceptions.ForbiddenException;
import com.duckutils.core.service.JwtService;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class UsageFacadeImplTest {

    private final UsageLimitService limits = mock(UsageLimitService.class);
    private final JwtService jwt = mock(JwtService.class);
    private final UsageFacadeImpl facade = new UsageFacadeImpl(mock(UsageService.class), limits, jwt);
    private final UUID userId = UUID.randomUUID();
    private final UUID resetId = UUID.randomUUID();

    @Test
    void usesTheResetOfTheSignedInUser() {
        facade.useReset(userId, "own", resetId);

        verify(limits).useReset(userId, resetId);
    }

    @Test
    void refusesToUseAResetWhileImpersonating() {
        when(jwt.extractImpersonator("admin")).thenReturn(UUID.randomUUID());

        assertThatThrownBy(() -> facade.useReset(userId, "admin", resetId))
                .isInstanceOf(ForbiddenException.class);
        verifyNoInteractions(limits);
    }
}
