package com.duckutils.agent.dto;

import java.util.List;

/** What happened to each conversation of an import, in the order sent. */
public record ImportConversationsResponse(List<ImportResult> results) {
}
