package com.duckutils.core.facade;

import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.UUID;

public interface EventFacade {

    /** The chat changes of the user as server-sent events, until the access token expires. */
    SseEmitter stream(UUID userId, String accessToken);
}
