package com.duckutils.agent.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.Map;

/**
 * What the Duck extension gave back for a {@code browser_request} event. {@code id} is the one of the event;
 * {@code ok} tells whether the action worked, and {@code error} says why not. The rest depends on the action:
 * {@code tab} and {@code image} (a base64 screenshot of a few MB), {@code text}, {@code elements} or {@code tabs}
 * (each tab with its {@code windowId}, {@code active}, {@code groupId} and {@code groupTitle}); grouping tabs gives
 * {@code groupId}, {@code groupTitle}, {@code tabIds} and {@code skipped} ({@code tabId} and {@code reason} of each
 * tab that was left out).
 * It goes to the agent as it came, so a field that is not set is left out.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record BrowserResultRequest(
        @NotBlank @Size(max = 100) String id,
        boolean ok,
        @Size(max = 10_000) String error,
        Map<String, Object> tab,
        @Size(max = 20_000_000) String image,
        @Size(max = 2_000_000) String text,
        @Size(max = 2000) List<Map<String, Object>> elements,
        @Size(max = 500) List<Map<String, Object>> tabs,
        Long groupId,
        @Size(max = 1000) String groupTitle,
        @Size(max = 500) List<Long> tabIds,
        @Size(max = 500) List<Map<String, Object>> skipped
) {

    public BrowserResultRequest(
            String id,
            boolean ok,
            String error,
            Map<String, Object> tab,
            String image,
            String text,
            List<Map<String, Object>> elements,
            List<Map<String, Object>> tabs
    ) {
        this(id, ok, error, tab, image, text, elements, tabs, null, null, null, null);
    }
}
