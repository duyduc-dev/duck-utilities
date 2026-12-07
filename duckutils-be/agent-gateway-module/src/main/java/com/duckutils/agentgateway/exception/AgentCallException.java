package com.duckutils.agentgateway.exception;

import lombok.Getter;

/** A call to the agent service failed. {@code rejected} means it answered and refused the request. */
@Getter
public class AgentCallException extends RuntimeException {

    private final boolean rejected;

    public AgentCallException(String message, boolean rejected, Throwable cause) {
        super(message, cause);
        this.rejected = rejected;
    }
}
