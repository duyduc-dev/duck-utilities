package com.duckutils.agent.dto;

import java.io.IOException;

/** One listening window; the web layer implements it on top of an SSE connection. */
public interface ConversationEventSink {

    /** @throws IOException when the client is gone */
    void send(ConversationEvent event) throws IOException;

    /** Writes something the client ignores, so an idle connection stays open and a closed one is noticed. */
    void keepalive() throws IOException;

    /** Ends the stream. */
    void complete();
}
