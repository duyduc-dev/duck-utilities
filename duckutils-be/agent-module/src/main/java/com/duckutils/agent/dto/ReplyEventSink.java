package com.duckutils.agent.dto;

import java.io.IOException;

/** Where the events of a reply go; the web layer implements it on top of an SSE connection. */
public interface ReplyEventSink {

    String MESSAGE_STARTED = "message_started";
    String DELTA = "delta";
    String TOOL_CALL = "tool_call";
    String TOOL_RESULT = "tool_result";
    String COMPLETED = "completed";
    String TITLE = "title";
    String ERROR = "error";

    /** @throws IOException when the client is gone; the reply still goes on and is saved */
    void send(String event, Object data) throws IOException;

    /** Called once, after the last event. */
    void complete();
}
