package com.duckutils.core.config;

import com.duckutils.agent.dto.PreparedReply;
import com.duckutils.agent.dto.AgentReplyRequest;
import com.duckutils.agent.dto.ReplyEventSink;
import com.duckutils.agent.services.ConversationAttachmentService;
import com.duckutils.agent.services.ConversationReplyService;
import com.duckutils.agent.services.ConversationService;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.GlobalExceptionHandler;
import com.duckutils.core.controller.AdminController;
import com.duckutils.core.controller.AdminServerController;
import com.duckutils.core.facade.AdminServerFacade;
import com.duckutils.core.controller.ConversationController;
import com.duckutils.core.facade.AdminFacade;
import com.duckutils.agent.services.ConversationEventService;
import com.duckutils.agent.services.impl.ConversationEventServiceImpl;
import com.duckutils.core.controller.EventController;
import com.duckutils.core.facade.impl.EventFacadeImpl;
import com.duckutils.core.facade.impl.ConversationFacadeImpl;
import com.duckutils.core.service.AuthenticatedUser;
import com.duckutils.core.service.JwtAuthenticationFilter;
import com.duckutils.core.service.JwtService;
import com.duckutils.core.service.SecurityErrorHandler;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.autoconfigure.context.ConfigurationPropertiesAutoConfiguration;
import org.springframework.boot.autoconfigure.context.PropertyPlaceholderAutoConfiguration;
import org.springframework.boot.autoconfigure.http.HttpMessageConvertersAutoConfiguration;
import org.springframework.boot.autoconfigure.jackson.JacksonAutoConfiguration;
import org.springframework.boot.autoconfigure.security.servlet.SecurityFilterAutoConfiguration;
import org.springframework.boot.autoconfigure.web.servlet.DispatcherServletAutoConfiguration;
import org.springframework.boot.autoconfigure.web.servlet.ServletWebServerFactoryAutoConfiguration;
import org.springframework.boot.autoconfigure.web.servlet.WebMvcAutoConfiguration;
import org.springframework.boot.autoconfigure.web.servlet.error.ErrorMvcAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.userdetails.UserDetailsService;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * The message stream through the real security chain on a real Tomcat (MockMvc makes no error dispatch).
 * The server is in this JVM, on a random port.
 */
@SpringBootTest(classes = SseSecurityTest.App.class, webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"spring.config.name=sse-security-test", "app.sse.timeout=500ms"})
class SseSecurityTest {

    @SpringBootConfiguration(proxyBeanMethods = false)
    @ImportAutoConfiguration({
            SecurityFilterAutoConfiguration.class, // puts the security chain first, as in the application
            PropertyPlaceholderAutoConfiguration.class, ConfigurationPropertiesAutoConfiguration.class,
            ServletWebServerFactoryAutoConfiguration.class, DispatcherServletAutoConfiguration.class,
            WebMvcAutoConfiguration.class, ErrorMvcAutoConfiguration.class,
            HttpMessageConvertersAutoConfiguration.class, JacksonAutoConfiguration.class})
    @Import({SecurityConfig.class, AppConfig.class, JwtAuthenticationFilter.class, SecurityErrorHandler.class,
            GlobalExceptionHandler.class, ConversationController.class, ConversationFacadeImpl.class,
            EventController.class, EventFacadeImpl.class, ConversationEventServiceImpl.class,
            AdminController.class, AdminServerController.class})
    static class App {
    }

    @LocalServerPort
    int port;

    @MockBean
    JwtService jwtService;
    @MockBean
    UserDetailsService userDetailsService;
    @MockBean
    ConversationService conversationService;
    @MockBean
    ConversationReplyService replyService;
    @MockBean
    com.duckutils.agent.services.MemoryService memoryService;
    @MockBean
    com.duckutils.agent.services.ConversationImportService importService;
    @MockBean
    ConversationAttachmentService attachmentService;

    @MockBean
    AdminFacade adminFacade;
    @MockBean
    AdminServerFacade adminServerFacade;
    @Autowired
    ConversationEventService events;

    private final UUID userId = UUID.randomUUID();

    @BeforeEach
    void signIn() {
        AuthenticatedUser user = new AuthenticatedUser(userId, "a@example.invalid", "unused", true, List.of());
        when(jwtService.isAccessToken("good")).thenReturn(true);
        when(jwtService.extractUsername("good")).thenReturn("a");
        when(jwtService.isTokenValid("good", user)).thenReturn(true);
        when(userDetailsService.loadUserByUsername("a")).thenReturn(user);
    }

    private HttpResponse<String> send(String token) throws Exception {
        HttpRequest.Builder request = HttpRequest
                .newBuilder(URI.create("http://localhost:" + port + "/api/v1/conversations/"
                        + UUID.randomUUID() + "/messages"))
                .header("Content-Type", "application/json")
                .header("Accept", "text/event-stream")
                .POST(HttpRequest.BodyPublishers.ofString("{\"content\":\"hi\"}"));
        if (token != null) {
            request.header("Authorization", "Bearer " + token);
        }
        return HttpClient.newHttpClient().send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void anErrorBeforeTheStreamKeepsItsStatusAndMessage() throws Exception {
        when(replyService.prepare(any(), any(), any(), any(), any(), any(), any(), anyBoolean()))
                .thenThrow(new ApiException(ResponseStatus.CONFLICT, "A reply is already being written"));

        HttpResponse<String> response = send("good");

        assertThat(response.statusCode()).isEqualTo(409);
        assertThat(response.body()).contains("409000", "A reply is already being written");
    }

    @Test
    void anUnexpectedErrorBeforeTheStreamIsNotTurnedIntoA401() throws Exception {
        when(replyService.prepare(any(), any(), any(), any(), any(), any(), any(), anyBoolean()))
                .thenThrow(new AssertionError("boom"));

        HttpResponse<String> response = send("good");

        assertThat(response.statusCode()).isEqualTo(500);
    }

    @Test
    void aStreamThatTimesOutJustEnds() throws Exception {
        PreparedReply reply = new PreparedReply(userId, UUID.randomUUID(), null, UUID.randomUUID(),
                new AgentReplyRequest(userId, UUID.randomUUID(), null, List.of()), false);
        when(replyService.prepare(any(), any(), any(), any(), any(), any(), any(), anyBoolean())).thenReturn(reply);
        doAnswer(call -> {
            ReplyEventSink sink = call.getArgument(1);
            sink.send("delta", Map.of("text", "half"));
            return null; // never completed: the stream times out
        }).when(replyService).start(any(), any());

        HttpResponse<String> response = send("good");

        assertThat(response.statusCode()).isEqualTo(200);
        assertThat(response.body()).contains("half").doesNotContain("401000", "500000");
    }

    @Test
    void aTokenThatExpiresDuringTheStreamDoesNotCutIt() throws Exception {
        PreparedReply reply = new PreparedReply(userId, UUID.randomUUID(), null, UUID.randomUUID(),
                new AgentReplyRequest(userId, UUID.randomUUID(), null, List.of()), false);
        when(replyService.prepare(any(), any(), any(), any(), any(), any(), any(), anyBoolean())).thenReturn(reply);
        doAnswer(call -> {
            ReplyEventSink sink = call.getArgument(1);
            new Thread(() -> {
                try {
                    Thread.sleep(100);
                    // from here on the token of the request is refused
                    when(jwtService.isAccessToken("good")).thenReturn(false);
                    sink.send("delta", Map.of("text", "after expiry"));
                    sink.complete();
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
            }).start();
            return null;
        }).when(replyService).start(any(), any());

        HttpResponse<String> response = send("good");

        assertThat(response.statusCode()).isEqualTo(200);
        assertThat(response.body()).contains("after expiry").doesNotContain("401000");
        assertThat(send("good").statusCode()).isEqualTo(401);
    }

    @Test
    void theEventStreamCarriesOnlyTheUsersChangesAndEndsWithTheToken() throws Exception {
        when(jwtService.extractExpiration("good")).thenReturn(new Date(System.currentTimeMillis() + 1500));
        UUID own = UUID.randomUUID();
        UUID others = UUID.randomUUID();
        HttpRequest request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/events"))
                .header("Authorization", "Bearer good")
                .header("Accept", "text/event-stream")
                .build();

        // the headers arrive with the first keepalive, so the window is listening from here on
        HttpResponse<java.io.InputStream> response =
                HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofInputStream());
        events.changed(UUID.randomUUID(), others);
        events.changed(userId, own);
        events.changed(userId, null);
        assertThat(events.isOnline(userId)).isTrue();
        String body = new String(response.body().readAllBytes(), StandardCharsets.UTF_8); // until the server closes

        assertThat(response.statusCode()).isEqualTo(200);
        assertThat(body)
                .contains(":keepalive")
                .contains("event:conversation")
                .contains("{\"type\":\"changed\",\"conversationId\":\"" + own + "\"}")
                .contains("{\"type\":\"changed\",\"conversationId\":null}")
                .doesNotContain(others.toString(), "401000", "500000");
    }

    @Test
    void onlyAnAdminCanSeeWhoIsOnline() throws Exception {
        for (String path : List.of("/api/v1/admin/users", "/api/v1/admin/users/" + UUID.randomUUID())) {
            HttpRequest request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                    .header("Authorization", "Bearer good")
                    .build();

            HttpResponse<String> response =
                    HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());

            assertThat(response.statusCode()).isEqualTo(403);
            assertThat(response.body()).doesNotContain("online");
        }
        verifyNoInteractions(adminFacade);
    }

    @Test
    void onlyAnAdminSeesTheServerHealth() throws Exception {
        String url = "http://localhost:" + port + "/api/v1/admin/server-health";

        HttpResponse<String> response = HttpClient.newHttpClient().send(
                HttpRequest.newBuilder(URI.create(url)).header("Authorization", "Bearer good").build(),
                HttpResponse.BodyHandlers.ofString());

        assertThat(response.statusCode()).isEqualTo(403);
        verifyNoInteractions(adminServerFacade);
    }

    /** The web app and the desktop app (Tauri), in development and in a release. */
    private static final List<String> APP_ORIGINS = List.of(
            "http://localhost:5173",
            "http://localhost:3000",
            "http://localhost:1420",
            "tauri://localhost",
            "http://tauri.localhost");

    private HttpResponse<String> preflight(String path, String origin) throws Exception {
        HttpRequest request = HttpRequest
                .newBuilder(URI.create("http://localhost:" + port + path))
                .header("Origin", origin)
                .header("Access-Control-Request-Method", "POST")
                .header("Access-Control-Request-Headers", "authorization,content-type")
                .method("OPTIONS", HttpRequest.BodyPublishers.noBody())
                .build();
        return HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void theWebAppAndTheDesktopAppPassTheCorsPreflightOfLoginAndTheChatStream() throws Exception {
        // the login and the SSE chat endpoint are answered by the same security filter and the same configuration
        for (String origin : APP_ORIGINS) {
            for (String path : List.of("/api/auth/login", "/api/v1/conversations/" + UUID.randomUUID() + "/messages")) {
                HttpResponse<String> response = preflight(path, origin);

                assertThat(response.statusCode()).as("%s %s", origin, path).isEqualTo(200);
                assertThat(response.headers().firstValue("Access-Control-Allow-Origin")).as(origin).contains(origin);
                assertThat(response.headers().firstValue("Access-Control-Allow-Credentials")).contains("true");
            }
        }
    }

    @Test
    void anotherOriginIsRefusedByTheCorsPreflight() throws Exception {
        for (String origin : List.of("https://evil.example", "tauri://evil", "http://tauri.localhost.evil.example")) {
            assertThat(preflight("/api/auth/login", origin).statusCode()).as(origin).isEqualTo(403);
        }
    }

    @Test
    void applicationYmlAllowsTheSameOriginsByDefault() throws Exception {
        try (var in = SseSecurityTest.class.getResourceAsStream("/application.yml")) {
            String yml = new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
            String line = yml.lines().filter(l -> l.contains("CORS_ALLOWED_ORIGINS")).findFirst().orElseThrow();

            for (String origin : APP_ORIGINS) {
                assertThat(line).contains(origin);
            }
        }
    }

    @Test
    void theEventStreamNeedsALogin() throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/events")).build();

        assertThat(HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString()).statusCode())
                .isEqualTo(401);
    }

    @Test
    void aNewRequestStillNeedsALogin() throws Exception {
        assertThat(send(null).statusCode()).isEqualTo(401);
        assertThat(send("bad").statusCode()).isEqualTo(401);
        HttpRequest error = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/error")).build();
        assertThat(HttpClient.newHttpClient().send(error, HttpResponse.BodyHandlers.ofString()).statusCode())
                .isEqualTo(401);
    }
    @Test
    void aReplyCanBeWrittenAgainWithOrWithoutABody() throws Exception {
        UUID conversation = UUID.randomUUID();
        UUID message = UUID.randomUUID();
        when(replyService.prepareRegeneration(any(), any(), any(), any(), anyBoolean()))
                .thenThrow(new ApiException(ResponseStatus.CONFLICT, "Only the last reply can be written again"));

        for (String body : new String[] {"", "{\"modelId\":\"m\",\"browserConnected\":true}"}) {
            HttpRequest.Builder request = HttpRequest
                    .newBuilder(URI.create("http://localhost:" + port + "/api/v1/conversations/" + conversation
                            + "/messages/" + message + "/regenerate"))
                    .header("Authorization", "Bearer good")
                    .header("Accept", "text/event-stream")
                    .POST(HttpRequest.BodyPublishers.ofString(body));
            if (!body.isEmpty()) {
                request.header("Content-Type", "application/json");
            }

            HttpResponse<String> response =
                    HttpClient.newHttpClient().send(request.build(), HttpResponse.BodyHandlers.ofString());

            assertThat(response.statusCode()).isEqualTo(409);
        }
        org.mockito.Mockito.verify(replyService).prepareRegeneration(userId, conversation, message, null, false);
        org.mockito.Mockito.verify(replyService).prepareRegeneration(userId, conversation, message, "m", true);
    }

}
