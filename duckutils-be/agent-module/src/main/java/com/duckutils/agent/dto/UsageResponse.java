package com.duckutils.agent.dto;

/** What a user did lately and how much room their files take. */
public record UsageResponse(Period today, Period week, Period month, long storageBytes) {

    public record Period(long chats, long messages, long documents) {
    }
}
