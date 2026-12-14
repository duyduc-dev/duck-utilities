package com.duckutils.agent.services.impl;

import com.duckutils.agent.dto.AgentMemory;
import com.duckutils.agent.dto.DeletedMemory;
import com.duckutils.agent.dto.MemoryChange;
import com.duckutils.agent.dto.MemoryDocument;
import com.duckutils.agent.dto.MemoryDocumentRequest;
import com.duckutils.agent.dto.MemoryDocumentSummary;
import com.duckutils.agent.dto.MemorySettings;
import com.duckutils.agent.dto.MemoryVersion;
import com.duckutils.agent.entities.UserMemory;
import com.duckutils.agent.entities.UserMemorySettings;
import com.duckutils.agent.entities.UserMemorySuggestion;
import com.duckutils.agent.entities.UserMemoryVersion;
import com.duckutils.agent.repositories.UserMemoryRepository;
import com.duckutils.agent.repositories.UserMemorySettingsRepository;
import com.duckutils.agent.repositories.UserMemorySuggestionRepository;
import com.duckutils.agent.repositories.UserMemoryVersionRepository;
import com.duckutils.agent.services.MemoryService;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

@Service
@RequiredArgsConstructor
public class MemoryServiceImpl implements MemoryService {

    static final int MAX_INSTRUCTIONS = 4000;
    static final int MAX_DOCUMENTS = 100;
    static final int MAX_TITLE = 80;
    static final int MAX_DESCRIPTION = 200;
    static final int MAX_CONTENT = 4000;
    static final int MAX_TOTAL = 100_000;
    /** The documents about the user are in every prompt in full. */
    static final int MAX_YOU_TOTAL = 8000;
    static final int MAX_VERSIONS = 10;
    static final Duration VERSION_LIFE = Duration.ofDays(30);
    private static final Set<String> CATEGORIES = Set.of("you", "topic", "area", "person");

    private final UserMemorySettingsRepository settingsRepository;
    private final UserMemoryRepository memories;
    private final UserMemoryVersionRepository versions;
    private final UserMemorySuggestionRepository suggestions;

    /** The checked and trimmed fields of a document. */
    private record Fields(String category, String title, String description, String content) {
    }

    @Override
    @Transactional(readOnly = true)
    public MemorySettings settings(UUID userId) {
        return toDto(stored(userId));
    }

    @Override
    @Transactional
    public MemorySettings saveSettings(UUID userId, MemorySettings settings) {
        if (settings.searchChats() == null || settings.generateMemory() == null
                || settings.includeSensitive() == null) {
            throw badRequest("searchChats, generateMemory and includeSensitive are required");
        }
        String instructions = settings.customInstructions() == null ? "" : settings.customInstructions().strip();
        if (instructions.length() > MAX_INSTRUCTIONS) {
            throw badRequest("Instructions can have at most " + MAX_INSTRUCTIONS + " characters");
        }
        UserMemorySettings row = stored(userId);
        row.setCustomInstructions(instructions);
        row.setSearchChats(settings.searchChats());
        row.setGenerateMemory(settings.generateMemory());
        row.setIncludeSensitive(settings.includeSensitive());
        row.setUpdatedAt(Instant.now());
        return toDto(settingsRepository.save(row));
    }

    @Override
    @Transactional(readOnly = true)
    public List<MemoryDocumentSummary> documents(UUID userId) {
        return all(userId).stream().map(MemoryDocumentSummary::from).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public MemoryDocument document(UUID userId, UUID id) {
        return MemoryDocument.from(owned(userId, id));
    }

    @Override
    @Transactional
    public MemoryDocument create(UUID userId, MemoryDocumentRequest request) {
        Fields fields = checked(request.category(), request.title(), request.description(), request.content());
        memories.lockUser(userId);
        requireRoom(userId, null, fields);
        return MemoryDocument.from(write(newMemory(userId, UUID.randomUUID()), fields));
    }

    @Override
    @Transactional
    public MemoryDocument update(UUID userId, UUID id, MemoryDocumentRequest request) {
        memories.lockUser(userId);
        UserMemory memory = owned(userId, id);
        Fields fields = changed(memory, request.category(), request.title(), request.description(), request.content());
        requireRoom(userId, id, fields);
        return MemoryDocument.from(replace(memory, fields));
    }

    @Override
    @Transactional
    public void delete(UUID userId, UUID id) {
        memories.lockUser(userId);
        remove(owned(userId, id));
    }

    @Override
    @Transactional
    public void deleteAll(UUID userId) {
        memories.lockUser(userId);
        memories.deleteAllOfUser(userId);
        versions.deleteAllOfUser(userId);
        suggestions.deleteAllOfUser(userId);
    }

    @Override
    @Transactional(readOnly = true)
    public List<MemoryVersion> versions(UUID userId, UUID id) {
        List<UserMemoryVersion> found = kept(versions.findByUserIdAndMemoryIdOrderByReplacedAtDesc(userId, id));
        if (found.isEmpty()) {
            owned(userId, id); // a document that never changed has none; any other id is not found
        }
        return found.stream().map(MemoryVersion::from).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<DeletedMemory> deleted(UUID userId) {
        Set<UUID> live = new HashSet<>();
        all(userId).forEach(memory -> live.add(memory.getId()));
        Map<UUID, DeletedMemory> found = new LinkedHashMap<>();
        for (UserMemoryVersion version : kept(versions.findByUserIdOrderByReplacedAtDesc(userId))) {
            if (!live.contains(version.getMemoryId())) {
                // the newest one is what the delete stored
                found.putIfAbsent(version.getMemoryId(), new DeletedMemory(version.getMemoryId(), version.getTitle(),
                        version.getCategory(), version.getReplacedAt()));
            }
        }
        return List.copyOf(found.values());
    }

    @Override
    @Transactional
    public MemoryDocument restore(UUID userId, UUID versionId) {
        memories.lockUser(userId);
        UserMemoryVersion version = versions.findByIdAndUserId(versionId, userId)
                .filter(found -> found.getReplacedAt().isAfter(oldestKept()))
                .orElseThrow(() -> new ResourceNotFoundException("Version not found"));
        Fields fields = new Fields(
                version.getCategory(), version.getTitle(), version.getDescription(), version.getContent());
        UserMemory memory = memories.findByIdAndUserId(version.getMemoryId(), userId).orElse(null);
        if (memory != null) {
            requireRoom(userId, memory.getId(), fields);
            return MemoryDocument.from(replace(memory, fields));
        }
        if (memories.existsById(version.getMemoryId())) { // never over a document of another user
            throw new ApiException(ResponseStatus.CONFLICT, "This memory exists already");
        }
        requireRoom(userId, null, fields);
        return MemoryDocument.from(write(newMemory(userId, version.getMemoryId()), fields));
    }

    @Override
    @Transactional
    public void purge(UUID userId, UUID id) {
        memories.lockUser(userId);
        List<UserMemoryVersion> found = versions.findByUserIdAndMemoryIdOrderByReplacedAtDesc(userId, id);
        if (found.isEmpty() || memories.findByIdAndUserId(id, userId).isPresent()) {
            throw new ResourceNotFoundException("Deleted memory not found");
        }
        versions.deleteAll(found);
    }

    @Override
    @Transactional
    public void dropOldVersions() {
        versions.deleteOlderThan(oldestKept());
    }

    @Override
    @Transactional(readOnly = true)
    public List<MemoryChange> suggestions(UUID userId) {
        Map<UUID, UserMemory> current = byId(userId);
        return suggestions.findByUserIdOrderByCreatedAtAsc(userId).stream()
                .map(suggestion -> waiting(suggestion, current.get(suggestion.getMemoryId())))
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public Map<UUID, List<MemoryChange>> suggestionsOfMessages(UUID userId, Collection<UUID> messageIds) {
        if (messageIds.isEmpty()) {
            return Map.of();
        }
        List<UserMemorySuggestion> found =
                suggestions.findByUserIdAndMessageIdInOrderByCreatedAtAsc(userId, messageIds);
        if (found.isEmpty()) {
            return Map.of();
        }
        Map<UUID, UserMemory> current = byId(userId);
        Map<UUID, List<MemoryChange>> result = new HashMap<>();
        found.forEach(suggestion -> result.computeIfAbsent(suggestion.getMessageId(), id -> new ArrayList<>())
                .add(waiting(suggestion, current.get(suggestion.getMemoryId()))));
        return result;
    }

    @Override
    @Transactional
    public MemoryDocument accept(UUID userId, UUID suggestionId) {
        memories.lockUser(userId); // before the read: a second accept must not find it
        UserMemorySuggestion suggestion = suggestion(userId, suggestionId);
        MemoryDocument result = null;
        if ("delete".equals(suggestion.getAction())) {
            remove(owned(userId, suggestion.getMemoryId()));
        } else {
            Fields fields = checked(suggestion.getCategory(), suggestion.getTitle(), suggestion.getDescription(),
                    suggestion.getContent());
            if ("add".equals(suggestion.getAction())) {
                if (memories.existsById(suggestion.getMemoryId())) {
                    throw new ApiException(ResponseStatus.CONFLICT, "This memory exists already");
                }
                requireRoom(userId, null, fields);
                result = MemoryDocument.from(write(newMemory(userId, suggestion.getMemoryId()), fields));
            } else {
                UserMemory memory = owned(userId, suggestion.getMemoryId());
                requireRoom(userId, memory.getId(), fields);
                result = MemoryDocument.from(replace(memory, fields));
            }
        }
        suggestions.delete(suggestion);
        return result;
    }

    @Override
    @Transactional
    public void dismiss(UUID userId, UUID suggestionId) {
        suggestions.delete(suggestion(userId, suggestionId));
    }

    @Override
    @Transactional(readOnly = true)
    public byte[] export(UUID userId) {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes, StandardCharsets.UTF_8)) {
            entry(zip, "instructions.md", stored(userId).getCustomInstructions());
            Set<String> names = new HashSet<>();
            for (UserMemory memory : all(userId)) {
                String base = memory.getCategory() + "/" + fileName(memory.getTitle());
                String name = base;
                // two titles can become one file name, and a disk may not tell cases apart
                for (int i = 2; !names.add(name.toLowerCase(Locale.ROOT)); i++) {
                    name = base + " (" + i + ")";
                }
                entry(zip, name + ".md", memory.getContent());
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return bytes.toByteArray();
    }

    @Override
    @Transactional(readOnly = true)
    public AgentMemory forReply(UUID userId) {
        UserMemorySettings settings = stored(userId);
        return new AgentMemory(
                settings.getCustomInstructions(),
                settings.isSearchChats(),
                settings.isGenerateMemory(),
                settings.isIncludeSensitive(),
                all(userId).stream().map(MemoryDocument::from).toList());
    }

    @Override
    @Transactional
    public MemoryChange apply(UUID userId, Map<String, Object> change, Reply confirmFor) {
        UUID id = uuid(change.get("id"));
        String action = String.valueOf(change.get("action"));
        // an edit by instruction may leave the id of a new document to us
        if (id == null && "add".equals(action) && change.get("id") == null) {
            id = UUID.randomUUID();
        }
        if (id == null || !List.of("add", "update", "delete").contains(action)) {
            return MemoryChange.rejected(id, null, "The change is not valid");
        }
        String title = null; // named in a rejection once it is known to hold no secret
        try {
            memories.lockUser(userId);
            if ("add".equals(action)) {
                Fields fields = checked(text(change, "category"), text(change, "title"),
                        text(change, "description"), text(change, "content"));
                title = fields.title();
                if (memories.existsById(id)) { // saving it would overwrite that one, maybe another user's
                    return MemoryChange.rejected(id, title, "This memory exists already");
                }
                UUID suggestionId = null;
                if (confirmFor == null) {
                    requireRoom(userId, null, fields);
                    write(newMemory(userId, id), fields);
                } else { // the limits are checked when the user accepts it
                    suggestionId = keep(userId, confirmFor, action, id, fields, fields.content());
                }
                return event(action, id, suggestionId, fields, fields.content(), null);
            }
            UserMemory memory = owned(userId, id);
            MemoryChange.Version previous = version(memory);
            title = memory.getTitle();
            boolean delete = "delete".equals(action);
            Fields fields = delete
                    ? new Fields(previous.category(), previous.title(), previous.description(), previous.content())
                    : changed(memory, text(change, "category"), text(change, "title"),
                            text(change, "description"), text(change, "content"));
            title = fields.title();
            String content = delete ? null : fields.content();
            UUID suggestionId = null;
            if (confirmFor != null) {
                suggestionId = keep(userId, confirmFor, action, id, fields, content);
            } else if (delete) {
                remove(memory);
            } else {
                requireRoom(userId, id, fields);
                replace(memory, fields);
            }
            return event(action, id, suggestionId, fields, content, previous);
        } catch (ApiException e) {
            return MemoryChange.rejected(id, title, e.getMessage()); // our own messages, without the memory
        }
    }

    private static MemoryChange event(String action, UUID id, UUID suggestionId, Fields fields, String content,
                                      MemoryChange.Version previous) {
        return new MemoryChange(action, id, suggestionId, fields.category(), fields.title(), fields.description(),
                content, previous, suggestionId != null, null);
    }

    private static MemoryChange.Version version(UserMemory memory) {
        return new MemoryChange.Version(
                memory.getCategory(), memory.getTitle(), memory.getDescription(), memory.getContent());
    }

    /** A waiting change as the browser knows it, against the document as it is now. */
    private static MemoryChange waiting(UserMemorySuggestion suggestion, UserMemory current) {
        return event(suggestion.getAction(), suggestion.getMemoryId(), suggestion.getId(),
                new Fields(suggestion.getCategory(), suggestion.getTitle(), suggestion.getDescription(),
                        suggestion.getContent()),
                suggestion.getContent(),
                current == null || "add".equals(suggestion.getAction()) ? null : version(current));
    }

    /** Stores a suggestion, in place of an older one of the same title. */
    private UUID keep(UUID userId, Reply reply, String action, UUID memoryId, Fields fields, String content) {
        suggestions.deleteByTitle(userId, fields.title());
        UserMemorySuggestion suggestion = new UserMemorySuggestion();
        suggestion.setId(UUID.randomUUID());
        suggestion.setUserId(userId);
        suggestion.setConversationId(reply.conversationId());
        suggestion.setMessageId(reply.messageId());
        suggestion.setMemoryId(memoryId);
        suggestion.setAction(action);
        suggestion.setCategory(fields.category());
        suggestion.setTitle(fields.title());
        suggestion.setDescription(fields.description());
        suggestion.setContent(content);
        suggestions.saveAndFlush(suggestion);
        return suggestion.getId();
    }

    private UserMemorySuggestion suggestion(UUID userId, UUID id) {
        return suggestions.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Suggestion not found"));
    }

    /** Overwrites a document, keeping what it held as a version. */
    private UserMemory replace(UserMemory memory, Fields fields) {
        boolean same = Objects.equals(memory.getCategory(), fields.category())
                && Objects.equals(memory.getTitle(), fields.title())
                && Objects.equals(memory.getDescription(), fields.description())
                && Objects.equals(memory.getContent(), fields.content());
        if (!same) {
            snapshot(memory);
        }
        return write(memory, fields);
    }

    private void remove(UserMemory memory) {
        snapshot(memory);
        memories.delete(memory);
    }

    private void snapshot(UserMemory memory) {
        UserMemoryVersion version = new UserMemoryVersion();
        version.setId(UUID.randomUUID());
        version.setUserId(memory.getUserId());
        version.setMemoryId(memory.getId());
        version.setCategory(memory.getCategory());
        version.setTitle(memory.getTitle());
        version.setDescription(memory.getDescription());
        version.setContent(memory.getContent());
        versions.saveAndFlush(version);

        List<UserMemoryVersion> all =
                versions.findByUserIdAndMemoryIdOrderByReplacedAtDesc(memory.getUserId(), memory.getId());
        List<UserMemoryVersion> current = kept(all);
        Set<UserMemoryVersion> stay = new HashSet<>(current.subList(0, Math.min(MAX_VERSIONS, current.size())));
        List<UserMemoryVersion> drop = all.stream().filter(old -> !stay.contains(old)).toList();
        if (!drop.isEmpty()) {
            versions.deleteAll(drop);
        }
    }

    private static Instant oldestKept() {
        return Instant.now().minus(VERSION_LIFE);
    }

    /** The versions young enough to be shown; older ones wait for the cleanup. */
    private static List<UserMemoryVersion> kept(List<UserMemoryVersion> found) {
        Instant cutoff = oldestKept();
        return found.stream().filter(version -> version.getReplacedAt().isAfter(cutoff)).toList();
    }

    private Map<UUID, UserMemory> byId(UUID userId) {
        Map<UUID, UserMemory> result = new HashMap<>();
        all(userId).forEach(memory -> result.put(memory.getId(), memory));
        return result;
    }

    private UserMemorySettings stored(UUID userId) {
        return settingsRepository.findById(userId).orElseGet(() -> {
            UserMemorySettings defaults = new UserMemorySettings();
            defaults.setUserId(userId);
            return defaults;
        });
    }

    private static MemorySettings toDto(UserMemorySettings row) {
        return new MemorySettings(row.getCustomInstructions(), row.isSearchChats(), row.isGenerateMemory(),
                row.isIncludeSensitive());
    }

    private List<UserMemory> all(UUID userId) {
        return memories.findByUserIdOrderByCreatedAtAscIdAsc(userId);
    }

    private static UserMemory newMemory(UUID userId, UUID id) {
        UserMemory memory = new UserMemory();
        memory.setId(id);
        memory.setUserId(userId);
        return memory;
    }

    private UserMemory write(UserMemory memory, Fields fields) {
        memory.setCategory(fields.category());
        memory.setTitle(fields.title());
        memory.setDescription(fields.description());
        memory.setContent(fields.content());
        return memories.saveAndFlush(memory);
    }

    private UserMemory owned(UUID userId, UUID id) {
        return memories.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Memory not found"));
    }

    /** Whether the title is free and the text fits, in place of {@code replaced} or, when null, as a new document. */
    private void requireRoom(UUID userId, UUID replaced, Fields fields) {
        List<UserMemory> every = all(userId);
        List<UserMemory> others = every.stream()
                .filter(memory -> !memory.getId().equals(replaced))
                .toList();
        String title = fields.title().toLowerCase(Locale.ROOT);
        if (others.stream().anyMatch(memory -> memory.getTitle().toLowerCase(Locale.ROOT).equals(title))) {
            throw new ApiException(ResponseStatus.CONFLICT, "A memory with this title exists already");
        }
        int length = others.stream().mapToInt(memory -> memory.getContent().length()).sum();
        if ((replaced == null && others.size() >= MAX_DOCUMENTS) || length + fields.content().length() > MAX_TOTAL) {
            throw new ApiException(ResponseStatus.CONFLICT, "The memory is full");
        }
        // only growth is refused, so that a user already over the cap can still shrink it
        int before = youLength(every);
        int after = youLength(others) + ("you".equals(fields.category()) ? fields.content().length() : 0);
        if (after > MAX_YOU_TOTAL && after > before) {
            throw new ApiException(ResponseStatus.CONFLICT,
                    "The documents about you can have at most " + MAX_YOU_TOTAL + " characters in total");
        }
    }

    private static int youLength(List<UserMemory> documents) {
        return documents.stream()
                .filter(memory -> "you".equals(memory.getCategory()))
                .mapToInt(memory -> memory.getContent().length())
                .sum();
    }

    /** The fields of {@code memory} with those that are not null replaced. */
    private static Fields changed(
            UserMemory memory, String category, String title, String description, String content) {
        return checked(
                category == null ? memory.getCategory() : category,
                title == null ? memory.getTitle() : title,
                description == null ? memory.getDescription() : description,
                content == null ? memory.getContent() : content);
    }

    private static Fields checked(String category, String title, String description, String content) {
        if (category == null || !CATEGORIES.contains(category)) {
            throw badRequest("category: you, topic, area or person");
        }
        Fields fields = new Fields(category, oneLine(title), oneLine(description),
                content == null ? "" : content.strip());
        requireLength("title", fields.title(), 1, MAX_TITLE);
        requireLength("description", fields.description(), 0, MAX_DESCRIPTION);
        requireLength("content", fields.content(), 1, MAX_CONTENT);
        if (SecretDetector.looksSecret(fields.title() + "\n" + fields.description() + "\n" + fields.content())) {
            throw badRequest("Passwords, keys, tokens and card numbers are not saved");
        }
        return fields;
    }

    private static void requireLength(String field, String value, int min, int max) {
        if (value.length() < min || value.length() > max) {
            throw badRequest(field + ": " + min + " to " + max + " characters");
        }
    }

    private static String oneLine(String value) {
        return value == null ? "" : value.replaceAll("\\s+", " ").strip();
    }

    /** Safe as one part of a path, on any system. */
    private static String fileName(String title) {
        String name = title.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "-").replaceAll("^\\.+|\\.+$", "").strip();
        return name.isEmpty() ? "untitled" : name;
    }

    private static void entry(ZipOutputStream zip, String name, String text) throws IOException {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(text.getBytes(StandardCharsets.UTF_8));
        zip.closeEntry();
    }

    private static String text(Map<String, Object> change, String field) {
        return change.get(field) instanceof String value ? value : null;
    }

    private static UUID uuid(Object value) {
        try {
            return value instanceof String text ? UUID.fromString(text) : null;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static ApiException badRequest(String message) {
        return new ApiException(ResponseStatus.BAD_REQUEST, message);
    }
}
