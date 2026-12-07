package com.duckutils.agentgateway.client;

import com.duckutils.agentgateway.dto.AgentChatRequest;
import com.duckutils.agentgateway.dto.AgentChatResponse;
import com.duckutils.agentgateway.dto.AgentRunStatus;
import com.duckutils.agentgateway.dto.AgentWorkflow;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.service.annotation.HttpExchange;
import org.springframework.web.service.annotation.PostExchange;
import org.springframework.web.service.annotation.GetExchange;
import org.springframework.web.service.annotation.DeleteExchange;

import java.util.List;

@HttpExchange(url = "/", accept = MediaType.APPLICATION_JSON_VALUE)
public interface AgentApiClient {

    @PostExchange(url = "/chat/stream", contentType = MediaType.APPLICATION_JSON_VALUE)
    AgentChatResponse startChat(@RequestBody AgentChatRequest request);

    @GetExchange(url = "/runs/{threadId}")
    AgentRunStatus getRunStatus(@PathVariable String threadId);

    @PostExchange(url = "/runs/{threadId}/cancel")
    void cancelRun(@PathVariable String threadId);

    @GetExchange(url = "/workflows")
    List<AgentWorkflow> listWorkflows();
}