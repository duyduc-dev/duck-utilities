package com.duckutils.agentgateway.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;
import java.util.Map;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AgentWorkflow {

    private String name;
    private String label;
    private String description;
    private String kind;
    private Boolean requiresLlm;
    private String inputMode;
    private List<AgentWorkflowStep> steps;
    private Map<String, Object> inputSchema;
}