package com.duckutils.core.facade.impl;

import com.duckutils.agent.dto.AgentChatRequest;
import com.duckutils.agent.dto.AgentChatResponse;
import com.duckutils.agent.dto.AgentRunStatus;
import com.duckutils.agent.dto.AgentWorkflow;
import com.duckutils.agent.dto.PdfTranslationRequest;
import com.duckutils.agent.service.AgentService;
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

    private final AgentService agentService;

    @Override
    public AgentChatResponse startChat(AgentChatRequest request) {
        return agentService.startChat(request);
    }

    @Override
    public AgentChatResponse startChat(String message, String threadId, String workflow, String modelId, Map<String, Object> payload) {
        return agentService.startChat(message, threadId, workflow, modelId, payload);
    }

    @Override
    public AgentRunStatus getRunStatus(String threadId) {
        return agentService.getRunStatus(threadId);
    }

    @Override
    public void cancelRun(String threadId) {
        agentService.cancelRun(threadId);
    }

    @Override
    public List<AgentWorkflow> listWorkflows() {
        return agentService.listWorkflows();
    }

    @Override
    public AgentChatResponse startPdfTranslation(PdfTranslationRequest request) {
        return agentService.startPdfTranslation(request);
    }

    @Override
    public AgentRunStatus pollUntilComplete(String threadId, int maxAttempts, long intervalMs) {
        return agentService.pollUntilComplete(threadId, maxAttempts, intervalMs);
    }
}