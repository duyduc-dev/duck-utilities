package com.duckutils.core.controller;

import com.duckutils.agentgateway.dto.AgentChatRequest;
import com.duckutils.agentgateway.dto.AgentChatResponse;
import com.duckutils.agentgateway.dto.AgentRunStatus;
import com.duckutils.agentgateway.dto.AgentWorkflow;
import com.duckutils.agentgateway.dto.PdfTranslationRequest;
import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.core.facade.AgentFacade;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/agent")
@RequiredArgsConstructor
public class AgentController {

    private final AgentFacade agentFacade;

    @PostMapping("/chat")
    public ResponseEntity<ResponseDto<AgentChatResponse>> startChat(
            @Valid @RequestBody AgentChatRequest request) {
        AgentChatResponse response = agentFacade.startChat(request);
        return ResponseEntity.ok(ResponseDto.success(response));
    }

    @GetMapping("/runs/{threadId}")
    public ResponseEntity<ResponseDto<AgentRunStatus>> getRunStatus(
            @PathVariable String threadId) {
        AgentRunStatus response = agentFacade.getRunStatus(threadId);
        return ResponseEntity.ok(ResponseDto.success(response));
    }

    @PostMapping("/runs/{threadId}/cancel")
    public ResponseEntity<ResponseDto<Void>> cancelRun(
            @PathVariable String threadId) {
        agentFacade.cancelRun(threadId);
        return ResponseEntity.ok(ResponseDto.success(null));
    }

    @GetMapping("/workflows")
    public ResponseEntity<ResponseDto<List<AgentWorkflow>>> listWorkflows() {
        List<AgentWorkflow> response = agentFacade.listWorkflows();
        return ResponseEntity.ok(ResponseDto.success(response));
    }

    @PostMapping("/pdf-translation")
    public ResponseEntity<ResponseDto<AgentChatResponse>> startPdfTranslation(
            @Valid @RequestBody PdfTranslationRequest request) {
        AgentChatResponse response = agentFacade.startPdfTranslation(request);
        return ResponseEntity.ok(ResponseDto.success(response));
    }

    @GetMapping("/runs/{threadId}/poll")
    public ResponseEntity<ResponseDto<AgentRunStatus>> pollRun(
            @PathVariable String threadId,
            @RequestParam(defaultValue = "30") int maxAttempts,
            @RequestParam(defaultValue = "2000") long intervalMs) {
        AgentRunStatus response = agentFacade.pollUntilComplete(threadId, maxAttempts, intervalMs);
        return ResponseEntity.ok(ResponseDto.success(response));
    }
}