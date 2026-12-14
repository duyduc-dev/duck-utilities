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
import com.duckutils.core.controller.ConversationController;
import com.duckutils.core.facade.impl.ConversationFacadeImpl;
import com.duckutils.core.service.AuthenticatedUser;
import com.duckutils.core.service.JwtAuthenticationFilter;
import com.duckutils.core.service.JwtService;
import com.duckutils.core.service.SecurityErrorHandler;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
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
            GlobalExceptionHandler.class, ConversationController.class, ConversationFacadeImpl.class})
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
    void aNewRequestStillNeedsALogin() throws Exception {
        assertThat(send(null).statusCode()).isEqualTo(401);
        assertThat(send("bad").statusCode()).isEqualTo(401);
        HttpRequest error = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/error")).build();
        assertThat(HttpClient.newHttpClient().send(error, HttpResponse.BodyHandlers.ofString()).statusCode())
                .isEqualTo(401);
    }
}
