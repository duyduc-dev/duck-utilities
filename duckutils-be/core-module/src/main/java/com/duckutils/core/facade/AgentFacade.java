package com.duckutils.core.facade;

import com.duckutils.agent.dto.AgentChatRequest;
import com.duckutils.agent.dto.AgentChatResponse;
import com.duckutils.agent.dto.AgentRunStatus;
import com.duckutils.agent.dto.AgentWorkflow;
import com.duckutils.agent.dto.PdfTranslationRequest;

import java.util.List;
import java.util.Map;

public interface AgentFacade {
    AgentChatResponse startChat(AgentChatRequest request);
    AgentChatResponse startChat(String message, String threadId, String workflow, String modelId, Map<String, Object> payload);
    AgentRunStatus getRunStatus(String threadId);
    void cancelRun(String threadId);
    List<AgentWorkflow> listWorkflows();
    AgentChatResponse startPdfTranslation(PdfTranslationRequest request);
    AgentRunStatus pollUntilComplete(String threadId, int maxAttempts, long intervalMs);
}