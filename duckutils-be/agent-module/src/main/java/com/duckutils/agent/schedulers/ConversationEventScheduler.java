package com.duckutils.agent.schedulers;

import com.duckutils.agent.services.ConversationEventService;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Keeps idle event streams open, and finds the ones whose client is gone. */
@Component
@RequiredArgsConstructor
public class ConversationEventScheduler {

    private final ConversationEventService events;

    @Scheduled(fixedDelayString = "PT25S")
    public void keepalive() {
        events.keepalive();
    }
}
