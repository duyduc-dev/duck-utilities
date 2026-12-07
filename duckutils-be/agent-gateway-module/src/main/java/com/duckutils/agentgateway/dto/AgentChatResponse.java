package com.duckutils.agentgateway.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.Map;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AgentChatResponse {

    private String threadId;
    private String runId;
    private String status; // queued, running, completed, failed, cancelled
    private Map<String, Object> result;
    private String error;
    private Long position; // queue position if queued
}