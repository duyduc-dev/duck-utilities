package com.duckutils.agent.client;

import com.duckutils.agent.dto.AgentChatMessage;
import com.duckutils.agent.dto.AgentReplyRequest;
import com.duckutils.agent.dto.ModelResponse;
import com.duckutils.agent.enums.MessageRole;
import com.duckutils.agent.exception.AgentCallException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.reactive.function.client.ClientRequest;
import org.springframework.web.reactive.function.client.ClientResponse;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Mono;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class AgentConversationClientTest {

    private static final String MODELS = """
            {"default_id":"b","models":[
              {"id":"a","name":"alpha","display_name":"Alpha (x)","provider":"x","is_default":false},
              {"id":"b","name":"beta","display_name":"Beta (y)","provider":"y","is_default":true}]}
            """;

    private final ObjectMapper json = new ObjectMapper();
    private final List<ClientRequest> requests = new ArrayList<>();
    private final UUID userId = UUID.randomUUID();

    private AgentConversationClient client(HttpStatus status, MediaType type, String body) {
        WebClient webClient = WebClient.builder()
                .baseUrl("http://agent/api/v1")
                .exchangeFunction(request -> {
                    requests.add(request);
                    return Mono.just(ClientResponse.create(status)
                            .header("Content-Type", type.toString())
                            .body(body)
                            .build());
                })
                .build();
        return new AgentConversationClient(webClient, json);
    }

    private AgentReplyRequest reply(String modelId) {
        return new AgentReplyRequest(userId, UUID.randomUUID(), modelId,
                List.of(new AgentChatMessage(MessageRole.USER, "hi")));
    }

    private static String sse(String... events) {
        return String.join("", events);
    }

    private static String event(String name, String data) {
        return "event: " + name + "\ndata: " + data + "\n\n";
    }

    // models

    @Test
    void mapsModelsInTheAgentsOrderAndFlagsTheDefault() {
        List<ModelResponse> models = client(HttpStatus.OK, MediaType.APPLICATION_JSON, MODELS).listModels(userId);

        assertThat(models).extracting(ModelResponse::id).containsExactly("a", "b");
        assertThat(models).extracting(ModelResponse::isDefault).containsExactly(false, true);
        assertThat(models.get(1).name()).isEqualTo("Beta (y)");
        assertThat(models.get(1).note()).isEqualTo("Default · y");
        assertThat(models.get(0).note()).isEqualTo("x");
        assertThat(requests.get(0).url().getPath()).isEqualTo("/api/v1/chat/models");
        assertThat(requests.get(0).headers().getFirst("X-User-Id")).isEqualTo(userId.toString());
    }

    @Test
    void eitherTheFlagOrTheDefaultIdMarksTheDefault() throws Exception {
        JsonNode body = json.readTree(
                "{\"default_id\":\"b\",\"models\":[{\"id\":\"a\",\"is_default\":true},{\"id\":\"b\"},{\"id\":\"c\"}]}");

        assertThat(AgentConversationClient.toModels(body))
                .extracting(ModelResponse::isDefault)
                .containsExactly(true, true, false);
    }

    @Test
    void aDescriptionReplacesTheProviderInTheNote() throws Exception {
        JsonNode body = json.readTree("""
                {"default_id":"a","models":[
                  {"id":"a","provider":"x","description":"Best for code"},
                  {"id":"b","provider":"y","description":"Fast"},
                  {"id":"c","provider":"z","description":""},
                  {"id":"d","provider":"w","description":null}]}
                """);

        assertThat(AgentConversationClient.toModels(body))
                .extracting(ModelResponse::note)
                .containsExactly("Default · Best for code", "Fast", "z", "w");
    }

    @Test
    void aModelIsSerializedWithTheIsDefaultProperty() throws Exception {
        String written = json.writeValueAsString(new ModelResponse("a", "Alpha", "x", true, "claude"));

        assertThat(json.readTree(written)).isEqualTo(json.readTree(
                "{\"id\":\"a\",\"name\":\"Alpha\",\"note\":\"x\",\"isDefault\":true,\"provider\":\"claude\"}"));
    }

    @Test
    void theModelListIsAskedForTheUserWithAUserIdQueryParameter() {
        client(HttpStatus.OK, MediaType.APPLICATION_JSON, MODELS).listModels(userId);

        assertThat(requests).hasSize(1);
        assertThat(requests.get(0).url().toString())
                .isEqualTo("http://agent/api/v1/chat/models?user_id=" + userId);
        assertThat(requests.get(0).headers().getFirst("X-User-Id")).isEqualTo(userId.toString());
    }

    @Test
    void theProviderOfAModelIsKeptAndIsEmptyWhenTheAgentSendsNone() throws Exception {
        var body = json.readTree("""
                {"models":[
                  {"id":"claude/claude-opus","display_name":"Claude Opus","provider":"claude"},
                  {"id":"plain","display_name":"Plain","provider":""},
                  {"id":"none","display_name":"None"}]}
                """);

        assertThat(AgentConversationClient.toModels(body))
                .extracting(ModelResponse::id, ModelResponse::provider)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("claude/claude-opus", "claude"),
                        org.assertj.core.groups.Tuple.tuple("plain", ""),
                        org.assertj.core.groups.Tuple.tuple("none", ""));
    }

    @Test
    void theConversationIdGoesToTheAgentAsTextOnlyWhenKnown() {
        UUID conversationId = UUID.randomUUID();
        var request = new AgentReplyRequest(userId, UUID.randomUUID(), "claude/claude-opus",
                List.of(new AgentChatMessage(MessageRole.USER, "hi", List.of())), com.duckutils.agent.dto.ReplyArtifacts.NONE,
                List.of(), null, false, conversationId);

        assertThat(AgentConversationClient.replyBody(request).get("conversation_id")).isEqualTo(conversationId.toString());
        assertThat(AgentConversationClient.replyBody(request).get("model_id")).isEqualTo("claude/claude-opus");
        assertThat(AgentConversationClient.replyBody(reply(null))).doesNotContainKey("conversation_id");
    }

    @Test
    void anEmptyOrOddModelsBodyGivesNoModels() throws Exception {
        assertThat(AgentConversationClient.toModels(null)).isEmpty();
        JsonNode odd = json.readTree("{\"models\":[{\"name\":\"no id\"},{\"id\":\"only-id\"}]}");
        assertThat(AgentConversationClient.toModels(odd))
                .extracting(ModelResponse::id, ModelResponse::name)
                .containsExactly(org.assertj.core.groups.Tuple.tuple("only-id", "only-id"));
    }

    @Test
    void aFailedModelsCallIsAnAgentCallException() {
        var client = client(HttpStatus.BAD_GATEWAY, MediaType.APPLICATION_JSON, "{}");

        assertThatThrownBy(() -> client.listModels(userId))
                .isInstanceOf(AgentCallException.class)
                .satisfies(e -> assertThat(((AgentCallException) e).isRejected()).isFalse());
    }

    // reply

    @Test
    void streamsTheDeltasOfACompletedReply() {
        String body = sse(": keepalive\n\n",
                event("started", "{\"run_id\":\"r\"}"),
                event("delta", "{\"text\":\"Hel\"}"),
                event("delta", "{\"text\":\"lo\"}"),
                event("completed", "{\"run_id\":\"r\",\"finish_reason\":\"stop\"}"));
        List<String> deltas = new ArrayList<>();
        AgentReplyRequest request = reply("model-1");

        client(HttpStatus.OK, MediaType.TEXT_EVENT_STREAM, body).streamReply(request, deltas::add);

        assertThat(deltas).containsExactly("Hel", "lo");
        ClientRequest sent = requests.get(0);
        assertThat(sent.url().getPath()).isEqualTo("/api/v1/chat/conversations/stream");
        assertThat(sent.headers().getFirst("X-User-Id")).isEqualTo(userId.toString());
    }

    @Test
    void streamReplyPassesToolEventsOn() {
        String body = sse(
                event("tool_call", "{\"tool\":\"calculator\",\"args\":{\"expression\":\"6*7\"}}"),
                event("tool_result", "{\"tool\":\"calculator\",\"ok\":true,\"result\":\"42\"}"),
                event("tool_step", "{\"tool\":\"translate_pdf\",\"kind\":\"step_progress\",\"progress\":{\"total\":4,\"completed\":1}}"),
                event("delta", "{\"text\":\"42\"}"),
                event("completed", "{\"run_id\":\"r\",\"finish_reason\":\"stop\"}"));
        List<String> deltas = new ArrayList<>();
        List<String> toolEvents = new ArrayList<>();
        List<java.util.Map<String, Object>> toolData = new ArrayList<>();

        client(HttpStatus.OK, MediaType.TEXT_EVENT_STREAM, body).streamReply(reply(null), deltas::add, (name, data) -> {
            toolEvents.add(name);
            toolData.add(data);
        });

        assertThat(toolEvents).containsExactly("tool_call", "tool_result", "tool_step");
        assertThat(toolData.get(0)).containsEntry("tool", "calculator");
        assertThat(toolData.get(1)).containsEntry("ok", true).containsEntry("result", "42");
        assertThat(toolData.get(2)).containsEntry("kind", "step_progress").containsKey("progress");
        assertThat(deltas).containsExactly("42");
    }

    @Test
    void streamReplyPassesTheUsageOfTheRequestOn() {
        String body = "event: usage\ndata: {\"input_tokens\":10,\"output_tokens\":5,\"total_tokens\":15}\n\n"
                + "event: completed\ndata: {}\n\n";
        List<Object> totals = new ArrayList<>();

        client(HttpStatus.OK, MediaType.TEXT_EVENT_STREAM, body).streamReply(reply(null), text -> {
        }, (name, data) -> {
            if ("usage".equals(name)) {
                totals.add(data.get("total_tokens"));
            }
        });

        assertThat(totals).containsExactly(15);
    }

    @Test
    void streamReplyPassesARevisedAnswerOnInOrderAndSkipsAnEmptyOne() {
        String body = sse(
                event("delta", "{\"text\":\"draft\"}"),
                event("revised", "{\"text\":\"\"}"),
                event("revised", "{\"text\":\"better\"}"),
                event("completed", "{\"run_id\":\"r\",\"finish_reason\":\"stop\"}"));
        List<String> seen = new ArrayList<>();

        client(HttpStatus.OK, MediaType.TEXT_EVENT_STREAM, body).streamReply(
                reply(null), text -> seen.add("delta " + text), (name, data) -> seen.add(name + " " + data.get("text")));

        assertThat(seen).containsExactly("delta draft", "revised better");
    }

    @Test
    void theRequestBodyHasRunIdMessagesAndOnlyAKnownModel() {
        AgentReplyRequest withModel = reply("m");
        var body = AgentConversationClient.replyBody(withModel);
        assertThat(body.get("run_id")).isEqualTo(withModel.runId().toString());
        assertThat(body.get("model_id")).isEqualTo("m");
        assertThat(body.get("messages")).isEqualTo(List.of(java.util.Map.of("role", "user", "content", "hi")));

        assertThat(AgentConversationClient.replyBody(reply(null))).doesNotContainKey("model_id");
        assertThat(AgentConversationClient.replyBody(reply(null))).doesNotContainKey("artifacts");
    }

    @Test
    @SuppressWarnings("unchecked")
    void theArtifactsOfTheConversationGoToTheAgentWithTheContentOfTheFocusedOneOnly() {
        UUID focusedId = UUID.randomUUID();
        UUID otherId = UUID.randomUUID();
        var artifacts = new com.duckutils.agent.dto.ReplyArtifacts(
                List.of(
                        new com.duckutils.agent.dto.ReplyArtifact(
                                focusedId, "Notes", 3, java.time.Instant.parse("2026-12-11T10:00:00Z"), "# Notes"),
                        new com.duckutils.agent.dto.ReplyArtifact(
                                otherId, "Plan", 1, java.time.Instant.parse("2026-12-10T10:00:00Z"), null)),
                focusedId,
                "section");
        var request = new AgentReplyRequest(userId, UUID.randomUUID(), null,
                List.of(new AgentChatMessage(MessageRole.USER, "hi")), artifacts);

        var sent = (java.util.Map<String, Object>) AgentConversationClient.replyBody(request).get("artifacts");

        assertThat(sent.get("focused_id")).isEqualTo(focusedId.toString());
        assertThat(sent.get("selection")).isEqualTo("section");
        var items = (List<java.util.Map<String, Object>>) sent.get("items");
        assertThat(items.get(0))
                .containsEntry("id", focusedId.toString())
                .containsEntry("title", "Notes")
                .containsEntry("version", 3)
                .containsEntry("content", "# Notes");
        assertThat(items.get(1)).doesNotContainKey("content");
    }

    @Test
    void sendsTheAttachmentsOfAUserMessageAndOmitsThemWhenThereAreNone() {
        UUID id = UUID.fromString("11111111-1111-1111-1111-111111111111");
        var attachment = new com.duckutils.agent.dto.AgentAttachment(id, "cat.png", "image/png",
                com.duckutils.agent.enums.AttachmentKind.IMAGE, "chat-attachments", id + ".png");
        var request = new AgentReplyRequest(userId, UUID.randomUUID(), null, List.of(
                new AgentChatMessage(MessageRole.USER, "see", List.of(attachment)),
                new AgentChatMessage(MessageRole.ASSISTANT, "ok"),
                new AgentChatMessage(MessageRole.USER, "again")));

        @SuppressWarnings("unchecked")
        var messages = (List<java.util.Map<String, Object>>) AgentConversationClient.replyBody(request).get("messages");

        assertThat(messages.get(0).get("attachments")).isEqualTo(List.of(java.util.Map.of(
                "id", id.toString(), "file_name", "cat.png", "content_type", "image/png", "kind", "image",
                "bucket", "chat-attachments", "path", id + ".png")));
        assertThat(messages.get(1)).doesNotContainKey("attachments");
        assertThat(messages.get(2)).doesNotContainKey("attachments");
    }

    @Test
    void anErrorEventFailsAfterTheDeltasBeforeIt() {
        String body = sse(event("started", "{}"),
                event("delta", "{\"text\":\"par\"}"),
                event("error", "{\"message\":\"rate limited\"}"));
        List<String> deltas = new ArrayList<>();
        var client = client(HttpStatus.OK, MediaType.TEXT_EVENT_STREAM, body);

        assertThatThrownBy(() -> client.streamReply(reply(null), deltas::add))
                .isInstanceOf(AgentCallException.class)
                .hasMessage("rate limited");
        assertThat(deltas).containsExactly("par");
    }

    @Test
    void aStreamThatEndsWithoutCompletedFails() {
        String body = sse(event("started", "{}"), event("delta", "{\"text\":\"x\"}"));
        var client = client(HttpStatus.OK, MediaType.TEXT_EVENT_STREAM, body);

        assertThatThrownBy(() -> client.streamReply(reply(null), text -> {
        })).isInstanceOf(AgentCallException.class).hasMessageContaining("without completing");
    }

    @Test
    void aRejectedRequestIsMarkedRejected() {
        var client = client(HttpStatus.CONFLICT, MediaType.APPLICATION_JSON, "{\"detail\":\"running\"}");

        assertThatThrownBy(() -> client.streamReply(reply(null), text -> {
        })).isInstanceOf(AgentCallException.class)
                .satisfies(e -> assertThat(((AgentCallException) e).isRejected()).isTrue());
    }

    // title

    private List<java.util.Map<String, Object>> titlesOf(String body) {
        List<java.util.Map<String, Object>> titles = new ArrayList<>();
        client(HttpStatus.OK, MediaType.TEXT_EVENT_STREAM, body).streamReply(reply("claude/claude-opus"), text -> {
        }, (name, data) -> {
            if ("title".equals(name)) {
                titles.add(data);
            }
        });
        return titles;
    }

    @Test
    void aTitleEventIsPassedOnWithItsTrimmedTitle() {
        String body = event("delta", "{\"text\":\"hi\"}")
                + event("title", "{\"title\":\"  Trip to Rome \"}")
                + event("completed", "{}");

        assertThat(titlesOf(body)).containsExactly(java.util.Map.of("title", "Trip to Rome"));
    }

    @Test
    void aMalformedOrEmptyTitleEventIsIgnoredAndTheReplyStillCompletes() {
        String body = event("title", "not json at all")
                + event("title", "{\"title\":\"\"}")
                + event("title", "{\"other\":\"x\"}")
                + event("title", "{\"title\":null}")
                + event("completed", "{}");

        assertThat(titlesOf(body)).isEmpty();
    }

    @Test
    void readsATitle() {
        var client = client(HttpStatus.OK, MediaType.APPLICATION_JSON, "{\"title\":\"  Trip to Rome \"}");

        assertThat(client.suggestTitle(userId, "plan my trip", List.of(), "m")).contains("Trip to Rome");
        assertThat(requests.get(0).url().getPath()).isEqualTo("/api/v1/chat/conversations/title");
    }

    @Test
    void theTitleRequestCarriesTheFileNamesOfAMessageWithoutText() {
        assertThat(AgentConversationClient.titleBody("", List.of("a b.pdf", "c.png"), "m")).isEqualTo(java.util.Map.of(
                "first_message", "",
                "attachment_names", List.of("a b.pdf", "c.png"),
                "model_id", "m"));
        // no names: the key is left out, as before
        assertThat(AgentConversationClient.titleBody("plan", List.of(), null)).isEqualTo(java.util.Map.of(
                "first_message", "plan"));
    }

    @Test
    void anEmptyTitleOrAFailureGivesNoTitle() {
        assertThat(client(HttpStatus.OK, MediaType.APPLICATION_JSON, "{\"title\":\"\"}")
                .suggestTitle(userId, "x", List.of(), null)).isEmpty();
        assertThat(client(HttpStatus.BAD_GATEWAY, MediaType.APPLICATION_JSON, "{}")
                .suggestTitle(userId, "x", List.of(), null)).isEmpty();
    }

    // client tools

    private AgentReplyRequest commandLineReply() {
        return new AgentReplyRequest(userId, UUID.randomUUID(), null,
                List.of(new AgentChatMessage(MessageRole.USER, "hi")),
                com.duckutils.agent.dto.ReplyArtifacts.NONE,
                List.of("read_file"));
    }

    private List<String> eventsOf(AgentReplyRequest request, String body) {
        List<String> events = new ArrayList<>();
        client(HttpStatus.OK, MediaType.TEXT_EVENT_STREAM, body)
                .streamReply(request, delta -> {
                }, (name, data) -> events.add(name + data));
        return events;
    }

    @Test
    void theClientToolsGoToTheAgentOnlyWhenThereAreSome() {
        assertThat(AgentConversationClient.replyBody(commandLineReply()).get("client_tools"))
                .isEqualTo(List.of("read_file"));
        assertThat(AgentConversationClient.replyBody(reply(null))).doesNotContainKey("client_tools");
    }

    @Test
    void aCommandLineReplyGetsTheToolCallsAndTheKeepalives() {
        String body = sse(": keepalive\n\n",
                event("client_tool_call",
                        "{\"callId\":\"c1\",\"tool\":\"read_file\",\"args\":{\"path\":\"a\"},\"timeoutSeconds\":600}"),
                event("completed", "{}"));

        List<String> events = eventsOf(commandLineReply(), body);

        assertThat(events).containsExactly(
                "keepalive{}",
                "client_tool_call{callId=c1, tool=read_file, args={path=a}, timeoutSeconds=600}");
    }

    @Test
    void aWebReplyGetsTheKeepalivesToo() {
        String body = sse(": keepalive\n\n", event("completed", "{}"));

        assertThat(eventsOf(reply(null), body)).containsExactly("keepalive{}");
    }

    @Test
    void aToolTheClientDidNotOfferFailsTheReply() {
        String body = sse(event("client_tool_call", "{\"callId\":\"c1\",\"tool\":\"run_command\",\"args\":{}}"),
                event("completed", "{}"));

        assertThatThrownBy(() -> eventsOf(commandLineReply(), body)).isInstanceOf(AgentCallException.class);
        assertThatThrownBy(() -> eventsOf(reply(null), body)).isInstanceOf(AgentCallException.class);
    }

    @Test
    void sendsAToolResultToTheRunAsTheUser() {
        UUID runId = UUID.randomUUID();

        client(HttpStatus.ACCEPTED, MediaType.APPLICATION_JSON, "{\"status\":\"accepted\"}")
                .submitToolResult(userId, runId,
                        new com.duckutils.agent.dto.ClientToolResultRequest("c1", "ok", ""));

        ClientRequest sent = requests.get(0);
        assertThat(sent.url().getPath()).isEqualTo("/api/v1/chat/conversations/" + runId + "/tool-results");
        assertThat(sent.headers().getFirst("X-User-Id")).isEqualTo(userId.toString());
    }

    @Test
    void aRefusedToolResultKeepsItsMeaning() {
        var expected = java.util.Map.of(
                HttpStatus.NOT_FOUND, HttpStatus.NOT_FOUND,
                HttpStatus.CONFLICT, HttpStatus.CONFLICT,
                HttpStatus.UNPROCESSABLE_ENTITY, HttpStatus.BAD_REQUEST,
                HttpStatus.UNAUTHORIZED, HttpStatus.BAD_GATEWAY,
                HttpStatus.INTERNAL_SERVER_ERROR, HttpStatus.BAD_GATEWAY);
        var result = new com.duckutils.agent.dto.ClientToolResultRequest("c1", "denied", "no");

        expected.forEach((fromAgent, toClient) -> {
            var client = client(fromAgent, MediaType.APPLICATION_JSON, "{}");

            assertThatThrownBy(() -> client.submitToolResult(userId, UUID.randomUUID(), result)).satisfies(e -> {
                HttpStatus status = e instanceof com.duckutils.common.exceptions.ResourceNotFoundException
                        ? HttpStatus.NOT_FOUND
                        : ((com.duckutils.common.exceptions.ApiException) e).getResponseStatus().getHttpStatus();
                assertThat(status).isEqualTo(toClient);
            });
        });
    }

    // browser

    @Test
    void theBrowserRequestsOfTheAgentReachTheFrontendUnchanged() {
        String body = sse(
                event("browser_request", "{\"id\":\"b1\",\"action\":\"click\",\"tabId\":7,\"index\":0}"),
                event("completed", "{}"));

        assertThat(eventsOf(reply(null), body))
                .containsExactly("browser_request{id=b1, action=click, tabId=7, index=0}");
    }

    @Test
    void browserConnectedGoesToTheAgentOnlyWhenTrue() {
        var connected = new AgentReplyRequest(userId, UUID.randomUUID(), null,
                List.of(new AgentChatMessage(MessageRole.USER, "hi")),
                com.duckutils.agent.dto.ReplyArtifacts.NONE, List.of(), null, true);

        assertThat(AgentConversationClient.replyBody(connected)).containsEntry("browser_connected", true);
        assertThat(AgentConversationClient.replyBody(reply(null))).doesNotContainKey("browser_connected");
    }

    @Test
    void sendsABrowserResultToTheAgentAsTheUser() {
        UUID runId = UUID.randomUUID();

        client(HttpStatus.NO_CONTENT, MediaType.APPLICATION_JSON, "")
                .submitBrowserResult(userId, runId,
                        new com.duckutils.agent.dto.BrowserResultRequest("b1", true, null, null, "AAAA", null, null, null));

        ClientRequest sent = requests.get(0);
        assertThat(sent.url().getPath()).isEqualTo("/api/v1/chat/browser-result");
        assertThat(sent.headers().getFirst("X-User-Id")).isEqualTo(userId.toString());
    }

    @Test
    void aRefusedBrowserResultKeepsItsMeaning() {
        var result = new com.duckutils.agent.dto.BrowserResultRequest("b1", false, "no", null, null, null, null, null);

        assertThatThrownBy(() -> client(HttpStatus.NOT_FOUND, MediaType.APPLICATION_JSON, "{}")
                .submitBrowserResult(userId, UUID.randomUUID(), result))
                .isInstanceOf(com.duckutils.common.exceptions.ResourceNotFoundException.class);
        assertThatThrownBy(() -> client(HttpStatus.INTERNAL_SERVER_ERROR, MediaType.APPLICATION_JSON, "{}")
                .submitBrowserResult(userId, UUID.randomUUID(), result))
                .isInstanceOf(com.duckutils.common.exceptions.ApiException.class);
    }
    @Test
    void groupingFieldsOfABrowserResultGoToTheAgentAsTheyCame() {
        UUID runId = UUID.randomUUID();
        var skipped = List.<java.util.Map<String, Object>>of(java.util.Map.of("tabId", 7, "reason", "pinned"));
        var grouped = new com.duckutils.agent.dto.BrowserResultRequest("b1", true, null, null, null, null, null,
                List.of(java.util.Map.of("id", 1, "windowId", 3, "active", true, "groupId", 5, "groupTitle", "Docs")),
                5L, null, List.of(1L, 2L), skipped);

        java.util.Map<String, Object> body = AgentConversationClient.browserResultBody(runId, grouped);

        assertThat(body).containsEntry("run_id", runId.toString()).containsEntry("groupId", 5L)
                .containsEntry("tabIds", List.of(1L, 2L)).containsEntry("skipped", skipped)
                .doesNotContainKeys("groupTitle", "error", "image");
        assertThat(body.get("tabs").toString()).contains("windowId=3", "active=true", "groupId=5", "groupTitle=Docs");
        // a group without a name has none to send
        assertThat(AgentConversationClient.browserResultBody(runId, new com.duckutils.agent.dto.BrowserResultRequest(
                "b2", true, null, null, null, null, null, null, 5L, null, List.of(), List.of())))
                .doesNotContainKey("groupTitle").containsEntry("tabIds", List.of());
        // an old result has none of them
        assertThat(AgentConversationClient.browserResultBody(runId,
                new com.duckutils.agent.dto.BrowserResultRequest("b3", false, "no", null, null, null, null, null)))
                .doesNotContainKeys("groupId", "groupTitle", "tabIds", "skipped");
    }

}
