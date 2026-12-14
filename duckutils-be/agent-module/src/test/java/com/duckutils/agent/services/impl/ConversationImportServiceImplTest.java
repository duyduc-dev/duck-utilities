package com.duckutils.agent.services.impl;

import com.duckutils.agent.dto.ImportConversationsRequest;
import com.duckutils.agent.dto.ImportResult;
import com.duckutils.agent.repositories.AgentConversationMessageRepository;
import com.duckutils.agent.repositories.AgentConversationRepository;
import com.duckutils.agent.services.ConversationAttachmentService;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ConversationImportServiceImplTest {

    private final AgentConversationRepository conversations = mock(AgentConversationRepository.class);
    private final AgentConversationMessageRepository messages = mock(AgentConversationMessageRepository.class);
    private final ConversationAttachmentService attachments = mock(ConversationAttachmentService.class);
    private final TransactionTemplate transaction = mock(TransactionTemplate.class);
    private final ObjectMapper mapper = new ObjectMapper();
    private final com.duckutils.agent.services.ConversationEventService events =
            org.mockito.Mockito.mock(com.duckutils.agent.services.ConversationEventService.class);
    private final ConversationImportServiceImpl service =
            new ConversationImportServiceImpl(conversations, messages, attachments, transaction, mapper, events);
    private final UUID userId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        when(transaction.execute(any())).thenAnswer(
                call -> call.<TransactionCallback<?>>getArgument(0).doInTransaction(null));
        when(conversations.insertImported(any(), any(), any(), any(), any(), any(), any())).thenReturn(1);
    }

    private List<ImportResult> run(String... chats) throws Exception {
        List<JsonNode> nodes = new java.util.ArrayList<>();
        for (String chat : chats) {
            nodes.add(mapper.readTree(chat.replace('\'', '"')));
        }
        return service.importConversations(userId, new ImportConversationsRequest("claude", nodes)).results();
    }

    private static String chat(String id, String title, String messages) {
        return "{'externalId':'" + id + "','title':'" + title + "','createdAt':'2024-01-02T03:04:05Z',"
                + "'updatedAt':'2024-02-03T04:05:06+07:00','messages':[" + messages + "]}";
    }

    private static final String HELLO = "{'role':'user','content':'hello','createdAt':'2024-01-02T03:04:05Z'}";

    @Test
    void savesTitleDatesAndTheMessagesInOrderLeavingBlankOnesOut() throws Exception {
        ImportResult result = run(chat("e1", "  My chat ", HELLO
                + ",{'role':'assistant','content':'  '},{'role':'assistant','content':'hi'}")).get(0);

        assertThat(result.status()).isEqualTo(ImportResult.Status.IMPORTED);
        assertThat(result.reason()).isNull();
        verify(conversations).insertImported(result.conversationId(), userId, "My chat",
                Instant.parse("2024-01-02T03:04:05Z"), Instant.parse("2024-02-02T21:05:06Z"), "claude", "e1");
        ArgumentCaptor<String> contents = ArgumentCaptor.forClass(String.class);
        verify(messages, times(2)).insertImported(
                any(), eq(result.conversationId()), anyString(), contents.capture(), any());
        assertThat(contents.getAllValues()).containsExactly("hello", "hi");
    }

    @Test
    void givesABlankTitleAFallbackAndCutsALongOne() throws Exception {
        run(chat("e1", " ", HELLO), chat("e2", "😀".repeat(300), HELLO));

        ArgumentCaptor<String> titles = ArgumentCaptor.forClass(String.class);
        verify(conversations, times(2)).insertImported(any(), any(), titles.capture(), any(), any(), any(), any());
        assertThat(titles.getAllValues()).containsExactly("Imported chat", "😀".repeat(255));
    }

    @Test
    void skipsAChatImportedBeforeAndSaysWhichConversationItIs() throws Exception {
        UUID existing = UUID.randomUUID();
        when(conversations.insertImported(any(), any(), any(), any(), any(), any(), any())).thenReturn(0);
        when(conversations.findImportedId(userId, "claude", "e1")).thenReturn(Optional.of(existing));

        assertThat(run(chat("e1", "t", HELLO)))
                .containsExactly(ImportResult.skipped("e1", existing, "already_imported"));
        verify(messages, never()).insertImported(any(), any(), any(), any(), any());
    }

    @Test
    void skipsAChatWithNothingToSay() throws Exception {
        assertThat(run(chat("e1", "t", "{'role':'user','content':''}")))
                .containsExactly(ImportResult.skipped("e1", null, "empty"));
        verify(conversations, never()).insertImported(any(), any(), any(), any(), any(), any(), any());
    }

    @Test
    void failsOnlyTheBadChatsAndGivesTheReason() throws Exception {
        String tooLong = "{'role':'user','content':'" + "x".repeat(100_001) + "'}";
        String tooMany = String.join(",", java.util.Collections.nCopies(2001, HELLO));

        List<ImportResult> results = run(
                chat("long", "t", tooLong),
                chat("many", "t", tooMany),
                chat("role", "t", "{'role':'system','content':'x'}"),
                chat("date", "t", "{'role':'user','content':'x','createdAt':'yesterday'}"),
                "{'externalId':'shape','messages':'none'}",
                chat("", "t", HELLO),
                chat("good", "t", HELLO));

        assertThat(results).extracting(ImportResult::reason).containsExactly(
                "message_too_long", "too_many_messages", "invalid_role", "invalid_date",
                "invalid_conversation", "invalid_external_id", null);
        assertThat(results.get(6).status()).isEqualTo(ImportResult.Status.IMPORTED);
    }

    @Test
    void aDatabaseErrorFailsOnlyThatChat() throws Exception {
        when(conversations.insertImported(any(), any(), any(), any(), any(), any(), eq("e1")))
                .thenThrow(new IllegalStateException("broken"));

        assertThat(run(chat("e1", "t", HELLO), chat("e2", "t", HELLO)))
                .extracting(ImportResult::status)
                .containsExactly(ImportResult.Status.FAILED, ImportResult.Status.IMPORTED);
    }

    @Test
    void linksTheFilesOfAMessageAndKeepsOneThatIsOnlyFiles() throws Exception {
        UUID file = UUID.randomUUID();

        ImportResult result = run(chat("e1", "t",
                "{'role':'user','content':' ','attachmentIds':['" + file + "']}")).get(0);

        assertThat(result.status()).isEqualTo(ImportResult.Status.IMPORTED);
        ArgumentCaptor<UUID> message = ArgumentCaptor.forClass(UUID.class);
        verify(messages).insertImported(
                message.capture(), eq(result.conversationId()), eq("USER"), eq(""), any());
        verify(attachments).link(userId, message.getValue(), List.of(file));
    }

    @Test
    void anAttachmentThatCannotBeLinkedFailsOnlyItsChat() throws Exception {
        UUID unknown = UUID.randomUUID();
        when(attachments.link(eq(userId), any(), eq(List.of(unknown))))
                .thenThrow(new ResourceNotFoundException("Attachment not found"));

        List<ImportResult> results = run(
                chat("unknown", "t", "{'role':'user','content':'x','attachmentIds':['" + unknown + "']}"),
                chat("broken", "t", "{'role':'user','content':'x','attachmentIds':['nope']}"),
                chat("null", "t", "{'role':'user','content':'x','attachmentIds':[null]}"),
                chat("good", "t", HELLO));

        assertThat(results).extracting(ImportResult::reason)
                .containsExactly("invalid_attachment", "invalid_attachment", "invalid_attachment", null);
    }

    @Test
    void leavesTheFilesAloneWhenTheChatWasImportedBefore() throws Exception {
        when(conversations.insertImported(any(), any(), any(), any(), any(), any(), any())).thenReturn(0);
        when(conversations.findImportedId(userId, "claude", "e1")).thenReturn(Optional.of(UUID.randomUUID()));

        run(chat("e1", "t", "{'role':'user','content':'x','attachmentIds':['" + UUID.randomUUID() + "']}"));

        verify(attachments, never()).link(any(), any(), any());
    }
}
