package com.duckutils.agentgateway.service;

import com.duckutils.agentgateway.client.AgentApiClient;
import com.duckutils.agentgateway.dto.AgentChatRequest;
import com.duckutils.agentgateway.dto.AgentChatResponse;
import com.duckutils.agentgateway.dto.AgentRunStatus;
import com.duckutils.agentgateway.dto.AgentWorkflow;
import com.duckutils.agentgateway.dto.PdfTranslationRequest;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.dto.response.ResponseStatus;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class AgentGatewayService {

    private final AgentApiClient agentApiClient;

    public AgentChatResponse startChat(AgentChatRequest request) {
        try {
            return agentApiClient.startChat(request);
        } catch (Exception e) {
            log.error("Failed to call agent API", e);
            throw new ApiException(ResponseStatus.EXTERNAL_SERVICE_ERROR,
                    "Failed to communicate with agent service: " + e.getMessage());
        }
    }

    public AgentChatResponse startChat(String message, String threadId, String workflow, String modelId, Map<String, Object> payload) {
        AgentChatRequest request = AgentChatRequest.builder()
                .message(message)
                .threadId(threadId)
                .workflow(workflow)
                .modelId(modelId)
                .payload(payload)
                .build();
        return startChat(request);
    }

    public AgentRunStatus getRunStatus(String threadId) {
        try {
            return agentApiClient.getRunStatus(threadId);
        } catch (Exception e) {
            log.error("Failed to get run status", e);
            throw new ApiException(ResponseStatus.EXTERNAL_SERVICE_ERROR,
                    "Failed to communicate with agent service: " + e.getMessage());
        }
    }

    public void cancelRun(String threadId) {
        try {
            agentApiClient.cancelRun(threadId);
        } catch (Exception e) {
            log.error("Failed to cancel run", e);
            throw new ApiException(ResponseStatus.EXTERNAL_SERVICE_ERROR,
                    "Failed to communicate with agent service: " + e.getMessage());
        }
    }

    public List<AgentWorkflow> listWorkflows() {
        try {
            return agentApiClient.listWorkflows();
        } catch (Exception e) {
            log.error("Failed to list workflows", e);
            throw new ApiException(ResponseStatus.EXTERNAL_SERVICE_ERROR,
                    "Failed to communicate with agent service: " + e.getMessage());
        }
    }

    public AgentChatResponse startPdfTranslation(PdfTranslationRequest request) {
        String threadId = request.getThreadId() != null ? request.getThreadId() : UUID.randomUUID().toString();

        Map<String, Object> payload = Map.of(
                "source_bucket", request.getSourceBucket(),
                "source_path", request.getSourcePath(),
                "source_language", request.getSourceLanguage(),
                "target_language", request.getTargetLanguage(),
                "target_bucket", request.getTargetBucket(),
                "target_path", request.getTargetPath(),
                "options", request.getOptions()
        );

        log.info("Starting PDF translation: threadId={}, source={}/{}, target={}/{}",
                threadId, request.getSourceBucket(), request.getSourcePath(),
                request.getTargetBucket(), request.getTargetPath());

        return startChat(
                "",
                threadId,
                "pdf_translation",
                null,
                payload
        );
    }

    public AgentRunStatus pollUntilComplete(String threadId, int maxAttempts, long intervalMs) {
        AgentRunStatus status = null;
        for (int i = 0; i < maxAttempts; i++) {
            status = getRunStatus(threadId);
            if (status == null) {
                throw new IllegalStateException("Run not found: " + threadId);
            }

            if ("completed".equals(status.getStatus()) || "failed".equals(status.getStatus()) || "cancelled".equals(status.getStatus())) {
                return status;
            }

            try {
                Thread.sleep(intervalMs);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("Polling interrupted", e);
            }
        }
        return status;
    }
}