package com.duckutils.core.facade.impl;

import com.duckutils.agentgateway.dto.AgentChatRequest;
import com.duckutils.agentgateway.dto.AgentChatResponse;
import com.duckutils.agentgateway.dto.AgentRunStatus;
import com.duckutils.agentgateway.dto.AgentWorkflow;
import com.duckutils.agentgateway.dto.PdfTranslationRequest;
import com.duckutils.agentgateway.service.AgentGatewayService;
import com.duckutils.core.facade.AgentFacade;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
@Slf4j
public class AgentFacadeImpl implements AgentFacade {

    private final AgentGatewayService agentGatewayService;

    @Override
    public AgentChatResponse startChat(AgentChatRequest request) {
        return agentGatewayService.startChat(request);
    }

    @Override
    public AgentChatResponse startChat(String message, String threadId, String workflow, String modelId, Map<String, Object> payload) {
        return agentGatewayService.startChat(message, threadId, workflow, modelId, payload);
    }

    @Override
    public AgentRunStatus getRunStatus(String threadId) {
        return agentGatewayService.getRunStatus(threadId);
    }

    @Override
    public void cancelRun(String threadId) {
        agentGatewayService.cancelRun(threadId);
    }

    @Override
    public List<AgentWorkflow> listWorkflows() {
        return agentGatewayService.listWorkflows();
    }

    @Override
    public AgentChatResponse startPdfTranslation(PdfTranslationRequest request) {
        return agentGatewayService.startPdfTranslation(request);
    }

    @Override
    public AgentRunStatus pollUntilComplete(String threadId, int maxAttempts, long intervalMs) {
        return agentGatewayService.pollUntilComplete(threadId, maxAttempts, intervalMs);
    }
}