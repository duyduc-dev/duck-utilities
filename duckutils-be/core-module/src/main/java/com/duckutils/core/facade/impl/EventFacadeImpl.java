package com.duckutils.core.facade.impl;

import com.duckutils.agent.dto.ConversationEvent;
import com.duckutils.agent.dto.ConversationEventSink;
import com.duckutils.agent.services.ConversationEventService;
import com.duckutils.core.facade.EventFacade;
import com.duckutils.core.service.JwtService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class EventFacadeImpl implements EventFacade {

    private final ConversationEventService events;
    private final JwtService jwtService;

    @Override
    public SseEmitter stream(UUID userId, String accessToken) {
        // the stream ends with the token; the client comes back with a new one
        long remaining = jwtService.extractExpiration(accessToken).getTime() - System.currentTimeMillis();
        SseEmitter emitter = new SseEmitter(Math.max(1, remaining)); // 0 would mean no timeout

        // an admin signed in as the user gets the events, but does not make the user look online
        boolean isOwnWindow = jwtService.extractImpersonator(accessToken) == null;

        ConversationEventSink sink = new ConversationEventSink() {
            @Override
            public void send(ConversationEvent event) throws IOException {
                emitter.send(SseEmitter.event().name("conversation").data(event, MediaType.APPLICATION_JSON));
            }

            @Override
            public void keepalive() throws IOException {
                emitter.send(SseEmitter.event().comment("keepalive"));
            }

            @Override
            public void complete() {
                emitter.complete();
            }
        };
        Runnable unsubscribe = events.subscribe(userId, sink, isOwnWindow);

        // without this a timeout is an error, answered with an error body
        emitter.onTimeout(emitter::complete);
        emitter.onCompletion(unsubscribe);
        emitter.onError(e -> unsubscribe.run());
        return emitter;
    }
}
