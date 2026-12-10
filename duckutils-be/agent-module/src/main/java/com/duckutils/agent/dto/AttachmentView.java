package com.duckutils.agent.dto;

/** One attachment in both of its forms: for the frontend and for the agent. */
public record AttachmentView(AttachmentResponse info, AgentAttachment forAgent) {
}
