package com.duckutils.core.controller;

import com.duckutils.core.facade.EventFacade;
import com.duckutils.core.service.AuthenticatedUser;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
@Tag(name = "Events", description = "Live changes for the windows of the signed-in user")
public class EventController {

    private final EventFacade eventFacade;

    /** Streams {@code conversation} events: {"type":"changed"|"deleted","conversationId":uuid or null}. */
    @GetMapping(value = "/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter events(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader("Authorization") String authorization) {
        return eventFacade.stream(user.getId(), authorization.replaceFirst("^Bearer ", ""));
    }
}
