package com.duckutils.agent.services.impl;

import com.duckutils.agent.dto.MemoryChange;
import com.duckutils.agent.dto.MemoryDocumentRequest;
import com.duckutils.agent.dto.MemorySettings;
import com.duckutils.agent.entities.UserMemory;
import com.duckutils.agent.entities.UserMemorySuggestion;
import com.duckutils.agent.entities.UserMemoryVersion;
import com.duckutils.agent.repositories.UserMemoryRepository;
import com.duckutils.agent.repositories.UserMemorySettingsRepository;
import com.duckutils.agent.repositories.UserMemorySuggestionRepository;
import com.duckutils.agent.repositories.UserMemoryVersionRepository;
import com.duckutils.agent.services.MemoryService;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.IntStream;
import java.util.zip.ZipInputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class MemoryServiceImplTest {

    @Mock UserMemorySettingsRepository settingsRepository;
    @Mock UserMemoryRepository memories;
    @Mock UserMemoryVersionRepository versions;
    @Mock UserMemorySuggestionRepository suggestions;

    final MemoryService.Reply reply = new MemoryService.Reply(UUID.randomUUID(), UUID.randomUUID());
    /** The version table, newest first. */
    final List<UserMemoryVersion> history = new ArrayList<>();

    MemoryServiceImpl service;

    final UUID userId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        service = new MemoryServiceImpl(settingsRepository, memories, versions, suggestions);
        when(versions.saveAndFlush(any())).thenAnswer(call -> {
            history.add(0, call.getArgument(0));
            return call.getArgument(0);
        });
        when(versions.findByUserIdAndMemoryIdOrderByReplacedAtDesc(any(), any())).thenAnswer(call -> history.stream()
                .filter(v -> v.getUserId().equals(call.getArgument(0)) && v.getMemoryId().equals(call.getArgument(1)))
                .toList());
        when(versions.findByUserIdOrderByReplacedAtDesc(any())).thenAnswer(call -> history.stream()
                .filter(v -> v.getUserId().equals(call.getArgument(0))).toList());
        when(versions.findByIdAndUserId(any(), any())).thenAnswer(call -> history.stream()
                .filter(v -> v.getId().equals(call.getArgument(0)) && v.getUserId().equals(call.getArgument(1)))
                .findFirst());
        org.mockito.Mockito.doAnswer(call -> {
            Iterable<UserMemoryVersion> gone = call.getArgument(0);
            gone.forEach(history::remove);
            return null;
        }).when(versions).deleteAll(any());
        when(settingsRepository.save(any())).thenAnswer(call -> call.getArgument(0));
        when(memories.saveAndFlush(any())).thenAnswer(call -> call.getArgument(0));
    }

    private UserMemory document(String title, String content) {
        UserMemory memory = new UserMemory();
        memory.setId(UUID.randomUUID());
        memory.setUserId(userId);
        memory.setCategory("topic");
        memory.setTitle(title);
        memory.setContent(content);
        when(memories.findByIdAndUserId(memory.getId(), userId)).thenReturn(Optional.of(memory));
        return memory;
    }

    private void stored(List<UserMemory> documents) {
        when(memories.findByUserIdOrderByCreatedAtAscIdAsc(userId)).thenReturn(documents);
    }

    private static MemoryDocumentRequest request(String title, String content) {
        return new MemoryDocumentRequest("topic", title, "", content);
    }

    private static Map<String, Object> change(String action, UUID id, String title, String content) {
        Map<String, Object> change = new LinkedHashMap<>();
        change.put("action", action);
        change.put("id", id.toString());
        if (title != null) {
            change.put("category", "topic");
            change.put("title", title);
            change.put("description", "d");
            change.put("content", content);
        }
        return change;
    }

    private static void assertStatus(Runnable call, ResponseStatus status) {
        assertThatThrownBy(call::run).isInstanceOfSatisfying(ApiException.class,
                e -> assertThat(e.getResponseStatus()).isEqualTo(status));
    }

    @Test
    void aUserWithoutARowHasTheDefaults() {
        assertThat(service.settings(userId)).isEqualTo(new MemorySettings("", true, true, false));
        assertThat(service.forReply(userId).documents()).isEmpty();
    }

    @Test
    void instructionsAreTrimmedAndLimited() {
        assertThat(service.saveSettings(userId, new MemorySettings("  be short \n", false, true, true)))
                .isEqualTo(new MemorySettings("be short", false, true, true));
        assertStatus(() -> service.saveSettings(userId, new MemorySettings("x".repeat(4001), true, true, true)),
                ResponseStatus.BAD_REQUEST);
        assertStatus(() -> service.saveSettings(userId, new MemorySettings("x", null, true, true)),
                ResponseStatus.BAD_REQUEST);
    }

    @Test
    void aTakenTitleAndAFullStoreAreRefused() {
        stored(List.of(document("Profile", "a")));
        assertStatus(() -> service.create(userId, request("profile", "b")), ResponseStatus.CONFLICT);

        stored(IntStream.range(0, 100).mapToObj(i -> document("t" + i, "x")).toList());
        assertStatus(() -> service.create(userId, request("new", "b")), ResponseStatus.CONFLICT);

        stored(IntStream.range(0, 25).mapToObj(i -> document("t" + i, "x".repeat(4000))).toList());
        assertStatus(() -> service.create(userId, request("new", "b")), ResponseStatus.CONFLICT);
        verify(memories, never()).saveAndFlush(any());
    }

    @Test
    void theFieldsAreChecked() {
        assertStatus(() -> service.create(userId, new MemoryDocumentRequest("work", "t", "", "c")),
                ResponseStatus.BAD_REQUEST);
        assertStatus(() -> service.create(userId, request("x".repeat(81), "c")), ResponseStatus.BAD_REQUEST);
        assertStatus(() -> service.create(userId, request("t", "x".repeat(4001))), ResponseStatus.BAD_REQUEST);
        assertStatus(() -> service.create(userId, request("t", "  ")), ResponseStatus.BAD_REQUEST);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "My password is hunter22",
            "API key: abcd1234efgh",
            "Uses sk-abcdefghij1234567890",
            "Card 4111 1111 1111 1111",
            "ghp_abcdefghijklmnopqrstuvwxyz123456"
    })
    void secretsAreRefused(String content) {
        assertStatus(() -> service.create(userId, request("t", content)), ResponseStatus.BAD_REQUEST);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "Uses a password manager", "Born in 1990, works with Java 21", "Prefers short token names"
    })
    void ordinaryTextIsSaved(String content) {
        assertThat(service.create(userId, request("t", content)).content()).isEqualTo(content);
    }

    @Test
    void anotherUsersDocumentIsNotFound() {
        UUID theirs = UUID.randomUUID();
        assertThatThrownBy(() -> service.document(userId, theirs)).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.update(userId, theirs, request("t", "c")))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.delete(userId, theirs)).isInstanceOf(ResourceNotFoundException.class);
        assertThat(service.apply(userId, change("update", theirs, "t", "c"), null).action()).isEqualTo("rejected");
        verify(memories, never()).saveAndFlush(any());
    }

    @Test
    void anAddWithAnIdThatExistsDoesNotOverwrite() {
        UUID taken = UUID.randomUUID();
        when(memories.existsById(taken)).thenReturn(true);

        assertThat(service.apply(userId, change("add", taken, "t", "c"), null).action()).isEqualTo("rejected");
        verify(memories, never()).saveAndFlush(any());
    }

    @Test
    void theAgentsChangesAreSavedAndCarryWhatWasThereBefore() {
        UUID id = UUID.randomUUID();
        assertThat(service.apply(userId, change("add", id, " Tools ", "Uses pnpm"), null))
                .isEqualTo(new MemoryChange("add", id, null, "topic", "Tools", "d", "Uses pnpm", null, false, null));

        UserMemory old = document("Tools", "Uses npm");
        var before = new MemoryChange.Version("topic", "Tools", "", "Uses npm");
        assertThat(service.apply(userId, change("update", old.getId(), "Tools", "Uses bun"), null))
                .isEqualTo(new MemoryChange(
                        "update", old.getId(), null, "topic", "Tools", "d", "Uses bun", before, false, null));

        MemoryChange deleted = service.apply(userId, change("delete", old.getId(), null, null), null);
        assertThat(deleted.content()).isNull();
        assertThat(deleted.previous()).isEqualTo(new MemoryChange.Version("topic", "Tools", "d", "Uses bun"));
        verify(memories).delete(old);
    }

    private UserMemorySuggestion suggestion(String action, UUID memoryId, String title, String content) {
        UserMemorySuggestion suggestion = new UserMemorySuggestion();
        suggestion.setId(UUID.randomUUID());
        suggestion.setUserId(userId);
        suggestion.setMessageId(reply.messageId());
        suggestion.setMemoryId(memoryId);
        suggestion.setAction(action);
        suggestion.setCategory("topic");
        suggestion.setTitle(title);
        suggestion.setContent(content);
        when(suggestions.findByIdAndUserId(suggestion.getId(), userId)).thenReturn(Optional.of(suggestion));
        return suggestion;
    }

    @Test
    void aChangeThatNeedsConfirmationIsKeptAsASuggestionAndNotSaved() {
        UserMemory old = document("Tools", "Uses npm");

        MemoryChange add = service.apply(userId, change("add", UUID.randomUUID(), "Other", "c"), reply);
        MemoryChange update = service.apply(userId, change("update", old.getId(), "Tools", "d"), reply);
        MemoryChange delete = service.apply(userId, change("delete", old.getId(), null, null), reply);

        assertThat(List.of(add, update, delete)).allSatisfy(event -> {
            assertThat(event.pending()).isTrue();
            assertThat(event.suggestionId()).isNotNull();
        });
        assertThat(old.getContent()).isEqualTo("Uses npm");
        verify(memories, never()).saveAndFlush(any());
        verify(memories, never()).delete(any(UserMemory.class));
        assertThat(history).isEmpty();
    }

    @Test
    void aNewerSuggestionReplacesTheOlderOneOfTheSameTitle() {
        service.apply(userId, change("add", UUID.randomUUID(), "Tools", "c"), reply);

        var order = org.mockito.Mockito.inOrder(suggestions);
        order.verify(suggestions).deleteByTitle(userId, "Tools");
        order.verify(suggestions).saveAndFlush(any());
    }

    @Test
    void acceptingSavesTheSuggestionAndRemovesIt() {
        UserMemory old = document("Tools", "Uses npm");
        stored(List.of(old));
        var update = suggestion("update", old.getId(), "Tools", "Uses bun");

        assertThat(service.accept(userId, update.getId()).content()).isEqualTo("Uses bun");
        assertThat(history).extracting(UserMemoryVersion::getContent).containsExactly("Uses npm");
        verify(suggestions).delete(update);

        var delete = suggestion("delete", old.getId(), "Tools", null);
        assertThat(service.accept(userId, delete.getId())).isNull();
        verify(memories).delete(old);

        var add = suggestion("add", UUID.randomUUID(), "New", "c");
        assertThat(service.accept(userId, add.getId()).id()).isEqualTo(add.getMemoryId());
    }

    @Test
    void aSuggestionThatNoLongerFitsStays() {
        stored(IntStream.range(0, 100).mapToObj(i -> document("t" + i, "x")).toList());
        var add = suggestion("add", UUID.randomUUID(), "New", "c");

        assertStatus(() -> service.accept(userId, add.getId()), ResponseStatus.CONFLICT);
        verify(suggestions, never()).delete(any(UserMemorySuggestion.class));
    }

    @Test
    void dismissingRemovesTheSuggestionAndAnotherUsersIsNotFound() {
        var add = suggestion("add", UUID.randomUUID(), "New", "c");
        UUID stranger = UUID.randomUUID();

        assertThatThrownBy(() -> service.accept(stranger, add.getId())).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.dismiss(stranger, add.getId())).isInstanceOf(ResourceNotFoundException.class);
        verify(suggestions, never()).delete(any(UserMemorySuggestion.class));

        service.dismiss(userId, add.getId());
        verify(suggestions).delete(add);
        verify(memories, never()).saveAndFlush(any());
    }

    @Test
    void aDeletedDocumentIsListedAndRestoredWithItsId() {
        UserMemory memory = document("Tools", "Uses npm");
        service.delete(userId, memory.getId());
        when(memories.findByIdAndUserId(memory.getId(), userId)).thenReturn(Optional.empty());

        assertThat(service.deleted(userId)).extracting("id", "title")
                .containsExactly(org.assertj.core.groups.Tuple.tuple(memory.getId(), "Tools"));
        var restored = service.restore(userId, history.get(0).getId());

        assertThat(restored.id()).isEqualTo(memory.getId());
        assertThat(restored.content()).isEqualTo("Uses npm");
    }

    @Test
    void restoringOverADocumentKeepsItsCurrentText() {
        UserMemory memory = document("Tools", "Uses npm");
        stored(List.of(memory));
        service.update(userId, memory.getId(), request("Tools", "Uses bun"));

        assertThat(service.restore(userId, history.get(0).getId()).content()).isEqualTo("Uses npm");
        assertThat(history).extracting(UserMemoryVersion::getContent).containsExactly("Uses bun", "Uses npm");
        assertThat(service.deleted(userId)).isEmpty();
    }

    @Test
    void restoreRefusesATakenTitleAndAnothersVersion() {
        UserMemory memory = document("Tools", "Uses npm");
        service.delete(userId, memory.getId());
        when(memories.findByIdAndUserId(memory.getId(), userId)).thenReturn(Optional.empty());
        stored(List.of(document("tools", "another")));
        UUID versionId = history.get(0).getId();

        assertStatus(() -> service.restore(userId, versionId), ResponseStatus.CONFLICT);
        assertThatThrownBy(() -> service.restore(UUID.randomUUID(), versionId))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.versions(UUID.randomUUID(), memory.getId()))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.purge(UUID.randomUUID(), memory.getId()))
                .isInstanceOf(ResourceNotFoundException.class);
        verify(memories, never()).saveAndFlush(any());
    }

    @Test
    void tenVersionsStayAndOldOnesAreGone() {
        UserMemory memory = document("Tools", "v0");
        IntStream.rangeClosed(1, 12).forEach(i -> service.update(userId, memory.getId(), request("Tools", "v" + i)));
        assertThat(service.versions(userId, memory.getId())).hasSize(10)
                .first().extracting("content").isEqualTo("v11");

        history.forEach(v -> v.setReplacedAt(Instant.now().minus(Duration.ofDays(31))));
        UUID old = history.get(0).getId();
        assertThat(service.versions(userId, memory.getId())).isEmpty();
        assertThatThrownBy(() -> service.restore(userId, old)).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void purgingRemovesADeletedDocumentForGoodButNeverALiveOne() {
        UserMemory memory = document("Tools", "Uses npm");
        service.update(userId, memory.getId(), request("Tools", "Uses bun"));
        assertThatThrownBy(() -> service.purge(userId, memory.getId())).isInstanceOf(ResourceNotFoundException.class);

        when(memories.findByIdAndUserId(memory.getId(), userId)).thenReturn(Optional.empty());
        service.purge(userId, memory.getId());
        assertThat(history).isEmpty();

        service.deleteAll(userId);
        verify(versions).deleteAllOfUser(userId);
        verify(suggestions).deleteAllOfUser(userId);
    }

    @Test
    void theDocumentsAboutTheUserCannotGrowPastTheirCapButCanShrink() {
        UserMemory first = document("a", "x".repeat(4000));
        UserMemory second = document("b", "x".repeat(4000));
        first.setCategory("you");
        second.setCategory("you");
        stored(List.of(first, second));
        var more = new MemoryDocumentRequest("you", "c", "", "y");

        assertStatus(() -> service.create(userId, more), ResponseStatus.CONFLICT);
        assertThat(service.create(userId, request("c", "y")).content()).isEqualTo("y");

        UserMemory third = document("d", "x".repeat(100));
        third.setCategory("you");
        stored(List.of(first, second, third)); // already over
        assertThat(service.update(userId, third.getId(), new MemoryDocumentRequest(null, null, null, "short"))
                .content()).isEqualTo("short");
        assertStatus(() -> service.update(userId, third.getId(),
                new MemoryDocumentRequest(null, null, null, "x".repeat(200))), ResponseStatus.CONFLICT);
    }

    @Test
    void theExportHoldsTheInstructionsAndOneSafelyNamedFileForEachDocument() throws IOException {
        stored(List.of(document("../etc/passwd", "one"), document("..-etc-passwd", "two")));
        Map<String, String> files = new LinkedHashMap<>();
        try (var zip = new ZipInputStream(new ByteArrayInputStream(service.export(userId)))) {
            for (var entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) {
                files.put(entry.getName(), new String(zip.readAllBytes(), StandardCharsets.UTF_8));
            }
        }

        assertThat(files).containsExactly(
                Map.entry("instructions.md", ""),
                Map.entry("topic/-etc-passwd.md", "one"),
                Map.entry("topic/-etc-passwd (2).md", "two"));
    }
}
