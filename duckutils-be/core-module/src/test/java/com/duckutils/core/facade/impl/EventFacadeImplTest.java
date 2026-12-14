package com.duckutils.core.facade.impl;

import com.duckutils.agent.services.ConversationEventService;
import com.duckutils.core.service.JwtService;
import org.junit.jupiter.api.Test;

import java.util.Date;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class EventFacadeImplTest {

    private final ConversationEventService events = mock(ConversationEventService.class);
    private final JwtService jwt = mock(JwtService.class);
    private final EventFacadeImpl facade = new EventFacadeImpl(events, jwt);
    private final UUID userId = UUID.randomUUID();

    @Test
    void onlyTheUsersOwnStreamCountsAsOnline() {
        when(jwt.extractExpiration(any())).thenReturn(new Date(System.currentTimeMillis() + 60_000));
        when(jwt.extractImpersonator("impersonation")).thenReturn(UUID.randomUUID());

        facade.stream(userId, "own");
        facade.stream(userId, "impersonation");

        verify(events).subscribe(eq(userId), any(), eq(true));
        verify(events).subscribe(eq(userId), any(), eq(false));
    }
}
