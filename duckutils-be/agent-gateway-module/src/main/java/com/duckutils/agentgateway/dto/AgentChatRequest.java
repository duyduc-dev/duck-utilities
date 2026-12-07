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
public class AgentChatRequest {

    private String message = "";
    private String threadId;
    private String workflow;
    private String modelId;
    private Map<String, Object> payload = Map.of();
}