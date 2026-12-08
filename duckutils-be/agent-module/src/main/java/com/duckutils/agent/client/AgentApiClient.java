package com.duckutils.agent.client;

import com.duckutils.agent.dto.AgentChatRequest;
import com.duckutils.agent.dto.AgentChatResponse;
import com.duckutils.agent.dto.AgentRunStatus;
import com.duckutils.agent.dto.AgentWorkflow;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.service.annotation.HttpExchange;
import org.springframework.web.service.annotation.PostExchange;
import org.springframework.web.service.annotation.GetExchange;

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