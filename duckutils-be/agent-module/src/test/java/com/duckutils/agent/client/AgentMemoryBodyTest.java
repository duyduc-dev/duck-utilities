package com.duckutils.agent.client;

import com.duckutils.agent.dto.AgentMemory;
import com.duckutils.agent.dto.AgentReplyRequest;
import com.duckutils.agent.dto.MemoryDocument;
import com.duckutils.agent.dto.ReplyArtifacts;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class AgentMemoryBodyTest {

    private static Map<String, Object> body(AgentMemory memory) {
        return AgentConversationClient.replyBody(new AgentReplyRequest(
                UUID.randomUUID(), UUID.randomUUID(), null, List.of(), ReplyArtifacts.NONE, List.of(), memory));
    }

    @Test
    void noMemoryNoField() {
        assertThat(body(null)).doesNotContainKey("memory");
    }

    @Test
    void theSettingsAndDocumentsAreSentInSnakeCase() {
        UUID id = UUID.randomUUID();
        var memory = new AgentMemory("Answer in Vietnamese.", true, false, false, List.of(new MemoryDocument(
                id, "you", "Profile", "Who they are", "Uses pnpm", Instant.parse("2026-12-14T00:00:00Z"))));
        Map<String, Object> document = Map.of("id", id.toString(), "category", "you", "title", "Profile",
                "description", "Who they are", "content", "Uses pnpm", "updated_at", "2026-12-14T00:00:00Z");

        assertThat(body(memory).get("memory")).isEqualTo(Map.of(
                "custom_instructions", "Answer in Vietnamese.",
                "search_chats", true,
                "generate_memory", false,
                "include_sensitive", false,
                "documents", List.of(document)));
        assertThat(AgentConversationClient.memoryEditBody("forget pnpm", "edit", memory)).isEqualTo(Map.of(
                "instruction", "forget pnpm",
                "mode", "edit",
                "include_sensitive", false,
                "documents", List.of(document)));
        assertThat(memory.toString()).doesNotContain("Vietnamese", "pnpm");
    }
}
