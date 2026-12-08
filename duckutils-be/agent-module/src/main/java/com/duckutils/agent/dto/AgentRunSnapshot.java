package com.duckutils.agent.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.fasterxml.jackson.databind.annotation.JsonNaming;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** What {@code GET /runs/{thread_id}} of the agent service returns. */
@JsonIgnoreProperties(ignoreUnknown = true)
@JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
public record AgentRunSnapshot(
        UUID threadId,
        String status,
        Map<String, Object> result,
        String error,
        List<Step> steps,
        Progress progress,
        Integer pageCount
) {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Step(String id, String label, String status) {
    }

    /** Counted in pages. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Progress(Integer total, Integer completed, Integer failed) {
    }
}
