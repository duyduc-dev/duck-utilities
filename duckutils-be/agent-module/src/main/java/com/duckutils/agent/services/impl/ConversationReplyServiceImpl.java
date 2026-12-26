package com.duckutils.agent.services.impl;

import com.duckutils.agent.client.ConversationAgent;
import com.duckutils.agent.config.ConversationProperties;
import com.duckutils.agent.dto.AgentChatMessage;
import com.duckutils.agent.dto.AgentMemory;
import com.duckutils.agent.dto.MemoryChange;
import com.duckutils.agent.dto.ArtifactRefResponse;
import com.duckutils.agent.dto.AttachmentResponse;
import com.duckutils.agent.dto.AttachmentView;
import com.duckutils.agent.dto.AgentReplyRequest;
import com.duckutils.agent.dto.ArtifactContextRequest;
import com.duckutils.agent.dto.BrowserResultRequest;
import com.duckutils.agent.dto.ClientToolResultRequest;
import com.duckutils.agent.dto.ConversationMessageResponse;
import com.duckutils.agent.dto.PreparedReply;
import com.duckutils.agent.dto.ReplyArtifacts;
import com.duckutils.agent.dto.ReplyEventSink;
import com.duckutils.agent.entities.AgentConversation;
import com.duckutils.agent.entities.AgentConversationMessage;
import com.duckutils.agent.enums.MessageRole;
import com.duckutils.agent.enums.MessageStatus;
import com.duckutils.agent.repositories.AgentConversationMessageRepository;
import com.duckutils.agent.repositories.AgentConversationRepository;
import com.duckutils.agent.services.ArtifactService;
import com.duckutils.agent.services.ConversationAttachmentService;
import com.duckutils.agent.services.ConversationEventService;
import com.duckutils.agent.services.UsageLimitService;
import com.duckutils.agent.services.ConversationReplyService;
import com.duckutils.agent.services.MemoryService;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.task.TaskExecutor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.RejectedExecutionException;

@Service
@Slf4j
public class ConversationReplyServiceImpl implements ConversationReplyService {

    static final String FAILED_MESSAGE = "The assistant could not answer. Please try again.";
    static final String ORPHANED_MESSAGE = "The reply was interrupted.";
    /** The agent makes no more; anything beyond is refused. */
    private static final int MAX_MEMORY_CHANGES = 3;

    private final AgentConversationRepository conversations;
    private final AgentConversationMessageRepository messages;
    private final ConversationAgent agent;
    private final TransactionTemplate transaction;
    private final TaskExecutor executor;
    private final ConversationProperties properties;
    private final ConversationAttachmentService attachments;
    private final ArtifactService artifacts;
    private final UsageLimitService usageLimits;
    private final MemoryService memories;
    private final ConversationEventService events;

    /** Replies this instance is streaming right now. */
    private final Set<UUID> live = ConcurrentHashMap.newKeySet();

    public ConversationReplyServiceImpl(
            AgentConversationRepository conversations,
            AgentConversationMessageRepository messages,
            ConversationAgent agent,
            TransactionTemplate transaction,
            TaskExecutor conversationExecutor,
            ConversationProperties properties,
            ConversationAttachmentService attachments,
            ArtifactService artifacts,
            UsageLimitService usageLimits,
            MemoryService memories,
            ConversationEventService events
    ) {
        this.conversations = conversations;
        this.messages = messages;
        this.agent = agent;
        this.transaction = transaction;
        this.executor = conversationExecutor;
        this.properties = properties;
        this.attachments = attachments;
        this.artifacts = artifacts;
        this.usageLimits = usageLimits;
        this.memories = memories;
        this.events = events;
    }

    @Override
    public PreparedReply prepare(
            UUID userId,
            UUID conversationId,
            String content,
            String modelId,
            List<UUID> attachmentIds,
            ArtifactContextRequest artifactContext,
            List<String> clientTools,
            boolean browserConnected
    ) {
        String model = modelId == null || modelId.isBlank() ? null : modelId.trim();
        List<String> tools = clientTools == null ? List.of() : clientTools.stream().distinct().toList();
        // before anything is saved: a refused message leaves no trace
        usageLimits.requireAllowed(userId);
        try {
            PreparedReply reply = transaction.execute(status ->
                    save(
                    userId, conversationId, content, model, attachmentIds, artifactContext, tools,
                    browserConnected));
            events.changed(userId, conversationId);
            return reply;
        } catch (DataIntegrityViolationException e) {
            // The one-running-reply index: another send got in between the check and the insert
            throw replyRunning();
        }
    }

    @Override
    public PreparedReply prepareRegeneration(
            UUID userId,
            UUID conversationId,
            UUID messageId,
            String modelId,
            boolean browserConnected
    ) {
        String model = modelId == null || modelId.isBlank() ? null : modelId.trim();
        usageLimits.requireAllowed(userId);
        try {
            PreparedReply reply = transaction.execute(status ->
                    saveRegeneration(userId, conversationId, messageId, model, browserConnected));
            events.changed(userId, conversationId);
            return reply;
        } catch (DataIntegrityViolationException e) {
            throw replyRunning();
        }
    }

    private PreparedReply saveRegeneration(
            UUID userId, UUID conversationId, UUID messageId, String modelId, boolean browserConnected) {
        AgentConversation conversation = requireIdle(userId, conversationId);
        List<AgentConversationMessage> saved = messages.findByAgentConversationIdOrderBySeqAsc(conversationId);
        AgentConversationMessage old = saved.stream()
                .filter(message -> message.getId().equals(messageId))
                .findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("Message not found"));
        int asked = saved.size() - 1;
        while (asked >= 0 && saved.get(asked).getRole() != MessageRole.USER) {
            asked--;
        }
        if (old != saved.getLast() || old.getRole() != MessageRole.ASSISTANT || asked < 0) {
            throw new ApiException(ResponseStatus.CONFLICT, "Only the last reply can be written again");
        }
        AgentConversationMessage user = saved.get(asked);
        List<AttachmentView> files = attachments.ofMessages(List.of(user.getId()))
                .getOrDefault(user.getId(), List.of());

        AgentConversationMessage reply =
                newMessage(conversationId, MessageRole.ASSISTANT, MessageStatus.RUNNING, modelId);
        reply.setReplacesMessageId(old.getId());
        return prepared(conversation, saved.subList(0, asked), user, files, reply,
                storedContext(userId, user), List.of(), browserConnected, false);
    }

    /** What the user message was sent about; an artifact deleted since then is left out. */
    private ArtifactContextRequest storedContext(UUID userId, AgentConversationMessage user) {
        JsonNode stored = user.getArtifactContext();
        if (stored == null) {
            return null;
        }
        UUID artifactId = stored.hasNonNull("artifactId")
                ? UUID.fromString(stored.get("artifactId").asText()) : null;
        if (artifactId != null && !artifacts.isOwned(userId, artifactId)) {
            artifactId = null;
        }
        List<UUID> mentioned = new ArrayList<>();
        stored.path("mentionedIds").forEach(id -> mentioned.add(UUID.fromString(id.asText())));
        return new ArtifactContextRequest(
                artifactId, stored.hasNonNull("selection") ? stored.get("selection").asText() : null, mentioned);
    }

    private AgentConversation requireIdle(UUID userId, UUID conversationId) {
        AgentConversation conversation = conversations.findByIdAndUserId(conversationId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversation not found"));
        if (messages.existsByAgentConversationIdAndStatus(conversationId, MessageStatus.RUNNING)) {
            throw replyRunning();
        }
        return conversation;
    }

    private PreparedReply save(
            UUID userId,
            UUID conversationId,
            String content,
            String modelId,
            List<UUID> attachmentIds,
            ArtifactContextRequest artifactContext,
            List<String> clientTools,
            boolean browserConnected
    ) {
        AgentConversation conversation = requireIdle(userId, conversationId);
        List<AgentConversationMessage> earlier = messages.findByAgentConversationIdOrderBySeqAsc(conversationId);

        AgentConversationMessage user = newMessage(conversationId, MessageRole.USER, MessageStatus.COMPLETED, null);
        // a message with only attachments has no text
        user.setContent(content == null ? "" : content);
        if (artifactContext != null) {
            ObjectNode stored = JsonNodeFactory.instance.objectNode();
            if (artifactContext.artifactId() != null) {
                stored.put("artifactId", artifactContext.artifactId().toString());
            }
            if (artifactContext.selection() != null && !artifactContext.selection().isBlank()) {
                stored.put("selection", artifactContext.selection());
            }
            if (artifactContext.mentionedIds() != null && !artifactContext.mentionedIds().isEmpty()) {
                var mentioned = stored.putArray("mentionedIds");
                artifactContext.mentionedIds().forEach(id -> mentioned.add(id.toString()));
            }
            user.setArtifactContext(stored);
        }
        user = messages.saveAndFlush(user); // flushed first so its seq is lower than the reply's
        List<AttachmentView> linked = attachments.link(userId, user.getId(), attachmentIds);
        AgentConversationMessage reply = newMessage(conversationId, MessageRole.ASSISTANT, MessageStatus.RUNNING, modelId);
        return prepared(conversation, earlier, user, linked, reply,
                artifactContext, clientTools, browserConnected, earlier.isEmpty());
    }

    /** Saves the running reply to {@code user} and builds what the agent is asked. */
    private PreparedReply prepared(
            AgentConversation conversation,
            List<AgentConversationMessage> earlier,
            AgentConversationMessage user,
            List<AttachmentView> linked,
            AgentConversationMessage reply,
            ArtifactContextRequest artifactContext,
            List<String> clientTools,
            boolean browserConnected,
            boolean firstMessage
    ) {
        UUID userId = conversation.getUserId();
        UUID conversationId = conversation.getId();
        String content = user.getContent();
        String modelId = reply.getModelId();
        AgentMemory memory = memories.forReply(userId);
        int budget = Math.max(0,
                properties.getContextBudgetTokens() - ContextWindow.tokens(content) - tokens(memory));
        reply = messages.saveAndFlush(reply);
        conversations.touch(conversation.getId(), Instant.now());

        // the documents of the conversation, and the one this message is about (linked here: sending is what links)
        ReplyArtifacts replyArtifacts = artifacts.forReply(userId, conversationId, artifactContext, content);
        List<UUID> earlierUserIds = earlier.stream()
                .filter(message -> message.getRole() == MessageRole.USER)
                .map(AgentConversationMessage::getId)
                .toList();
        List<AgentChatMessage> history = new ArrayList<>(
                ContextWindow.select(earlier, budget, attachments.ofMessages(earlierUserIds)));
        history.add(new AgentChatMessage(
                MessageRole.USER, content, linked.stream().map(AttachmentView::forAgent).toList()));
        return new PreparedReply(
                userId,
                conversationId,
                ConversationMessageResponse.from(user, linked.stream().map(AttachmentView::info).toList()),
                reply.getId(),
                new AgentReplyRequest(userId, reply.getId(), modelId, history, replyArtifacts, clientTools, memory,
                        browserConnected, conversationId),
                firstMessage);
    }

    /**
     * What the memory adds to the prompt: the instructions, the documents about the user in full, and one line for
     * each other document. The agent reads those only when it needs them.
     */
    private static int tokens(AgentMemory memory) {
        if (memory == null) {
            return 0;
        }
        return ContextWindow.tokens(memory.customInstructions()) + memory.documents().stream()
                .mapToInt(document -> ContextWindow.tokens(document.id() + " " + document.category() + " "
                        + document.title() + " " + document.description()
                        + ("you".equals(document.category()) ? " " + document.content() : "")))
                .sum();
    }

    private static AgentConversationMessage newMessage(
            UUID conversationId, MessageRole role, MessageStatus status, String modelId) {
        AgentConversationMessage message = new AgentConversationMessage();
        message.setId(UUID.randomUUID());
        message.setAgentConversationId(conversationId);
        message.setRole(role);
        message.setStatus(status);
        message.setModelId(modelId);
        return message;
    }

    private static ApiException replyRunning() {
        return new ApiException(ResponseStatus.CONFLICT, "A reply is already being written");
    }

    @Override
    public void submitToolResult(
            UUID userId,
            UUID conversationId,
            UUID messageId,
            ClientToolResultRequest result
    ) {
        conversations.findByIdAndUserId(conversationId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversation not found"));
        AgentConversationMessage reply = messages.findById(messageId)
                .filter(message -> message.getAgentConversationId().equals(conversationId))
                .filter(message -> message.getRole() == MessageRole.ASSISTANT)
                .orElseThrow(() -> new ResourceNotFoundException("Message not found"));
        if (reply.getStatus() != MessageStatus.RUNNING) {
            throw new ApiException(ResponseStatus.CONFLICT, "The reply is no longer running");
        }

        // the run id of the agent is the id of the reply; the user comes from the login, never from the body
        agent.submitToolResult(userId, messageId, result);
    }

    @Override
    public void submitBrowserResult(
            UUID userId,
            UUID conversationId,
            UUID messageId,
            BrowserResultRequest result
    ) {
        conversations.findByIdAndUserId(conversationId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversation not found"));
        AgentConversationMessage reply = messages.findById(messageId)
                .filter(message -> message.getAgentConversationId().equals(conversationId))
                .filter(message -> message.getRole() == MessageRole.ASSISTANT)
                .orElseThrow(() -> new ResourceNotFoundException("Message not found"));
        if (reply.getStatus() != MessageStatus.RUNNING) {
            throw new ApiException(ResponseStatus.CONFLICT, "The reply is no longer running");
        }

        // the run id of the agent is the id of the reply; the user comes from the login, never from the body
        agent.submitBrowserResult(userId, messageId, result);
    }

    @Override
    public void start(PreparedReply reply, ReplyEventSink sink) {
        live.add(reply.assistantMessageId());
        try {
            executor.execute(() -> stream(reply, sink));
        } catch (RejectedExecutionException e) {
            live.remove(reply.assistantMessageId());
            finish(reply.assistantMessageId(), "", MessageStatus.FAILED, "Too many replies are running", TokenCount.NONE, null);
            throw new ApiException(ResponseStatus.INTERNAL_SERVER_ERROR, "Too many replies are running");
        }
    }

    /** Runs the whole reply on the calling thread. */
    void stream(PreparedReply reply, ReplyEventSink sink) {
        UUID id = reply.assistantMessageId();
        Emitter emitter = new Emitter(sink);
        StringBuilder text = new StringBuilder();
        List<AttachmentResponse> madeFiles = new ArrayList<>(); // files the assistant made for this reply
        ObjectNode[] asked = {null}; // the question the reply ended with, if any
        boolean isCommandLine = !reply.request().clientTools().isEmpty();
        TokenCount[] counted = {TokenCount.NONE}; // what the reply used, saved on it
        try {
            emitter.send(ReplyEventSink.MESSAGE_STARTED,
                    Map.of("userMessage", reply.userMessage(), "assistantMessageId", id));

            // A Claude model names the conversation itself: until it does, the start of the first message is the title
            boolean isClaudeModel = reply.request().modelId() != null && reply.request().modelId().startsWith("claude/");
            String[] temporaryTitle = {null}; // what the title is until the model names it
            boolean[] named = {false};
            if (reply.firstMessage() && isClaudeModel) {
                temporaryTitle[0] = fitTitle(oneLine(reply.userMessage().content()));
                applyTitle(reply, emitter, temporaryTitle[0], AgentConversation.DEFAULT_TITLE);
            } else if (reply.firstMessage()) {
                // other models: titled from the first user message, before the reply
                applyTitle(reply, emitter, getTitle(reply), AgentConversation.DEFAULT_TITLE);
            }

            // the agent counts the tokens of the whole request, so the last count is the one that matters
            long[] usedTokens = {0};
            int[] memoryChanges = {0};
            RuntimeException failure = null;
            try {
                long[] lastFlush = {System.nanoTime()};
                agent.streamReply(reply.request(), delta -> {
                    text.append(delta);
                    emitter.send(ReplyEventSink.DELTA, Map.of("text", delta));
                    if (System.nanoTime() - lastFlush[0] >= properties.getFlushInterval().toNanos()) {
                        lastFlush[0] = System.nanoTime();
                        transaction.executeWithoutResult(
                                s -> messages.saveProgress(id, text.toString(), Instant.now()));
                    }
                    if (isCommandLine) {
                        emitter.requireClient();
                    }
                }, (event, data) -> {
                    if (ReplyEventSink.KEEPALIVE.equals(event)) {
                        emitter.keepalive();
                        if (isCommandLine) {
                            emitter.requireClient();
                        }
                        return;
                    }
                    if (ReplyEventSink.TITLE.equals(event)) {
                        // the first title names the conversation, unless the user renamed it meanwhile
                        boolean isWanted = temporaryTitle[0] != null && !named[0];
                        String title = fitTitle(oneLine(data.get("title") instanceof String eventTitle ? eventTitle : ""));
                        if (isWanted && !title.equals(AgentConversation.DEFAULT_TITLE)) {
                            named[0] = true;
                            try {
                                applyTitle(reply, emitter, title, temporaryTitle[0]);
                            } catch (RuntimeException e) {
                                log.warn("The title of the reply {} was not saved: {}", id, e.getMessage());
                            }
                        }
                        return; // the browser is told by applyTitle, and only when the title changed
                    }
                    if ("usage".equals(event)) {
                        if (data.get("total_tokens") instanceof Number total) {
                            usedTokens[0] = total.longValue();
                        }
                        counted[0] = counted[0].updatedBy(data);
                        return; // not for the browser
                    }
                    if (ReplyEventSink.REVISED.equals(event)) {
                        text.setLength(0);
                        text.append(data.get("text"));
                        emitter.send(ReplyEventSink.REVISED, data);
                        // saved at once: a client that reloads must not see the replaced draft
                        lastFlush[0] = System.nanoTime();
                        transaction.executeWithoutResult(
                                x -> messages.saveProgress(id, text.toString(), Instant.now()));
                        if (isCommandLine) {
                            emitter.requireClient();
                        }
                        return;
                    }
                    if (ReplyEventSink.MEMORY.equals(event)) {
                        // without memory in the request (an admin signed in as the user) nothing is saved
                        if (reply.request().memory() != null) {
                            emitter.send(ReplyEventSink.MEMORY,
                                    changeMemory(reply, data, ++memoryChanges[0]));
                        }
                        if (isCommandLine) {
                            emitter.requireClient();
                        }
                        return;
                    }
                    if ("question".equals(event)) {
                        ObjectNode question = JsonNodeFactory.instance.objectNode();
                        question.put("question", String.valueOf(data.get("question")));
                        ArrayNode options = question.putArray("options");
                        if (data.get("options") instanceof List<?> items) {
                            items.forEach(item -> options.add(String.valueOf(item)));
                        }
                        asked[0] = question;
                    }
                    if (!"file".equals(event)) {
                        emitter.send(event, data); // tool activity is only shown live; it is not saved
                        if (isCommandLine) {
                            emitter.requireClient();
                        }
                        return;
                    }

                    // a file the assistant made: it becomes an attachment of this reply
                    try {
                        AttachmentView made = attachments.addGenerated(
                                reply.userId(),
                                id,
                                String.valueOf(data.get("file_name")),
                                String.valueOf(data.get("path")),
                                String.valueOf(data.get("content_type")));
                        madeFiles.add(made.info());
                    } catch (RuntimeException e) {
                        log.warn("The file made for the reply {} was not attached: {}", id, e.getMessage());
                    }
                });
            } catch (RuntimeException e) {
                failure = e;
            }

            // counted however the reply ended, and before the client hears of the end
            try {
                usageLimits.record(reply.userId(), usedTokens[0]);
            } catch (RuntimeException e) {
                log.error("The usage of the reply {} was not counted", id, e);
            }

            if (failure != null) {
                log.warn("The reply {} failed: {}", id, failure.getMessage());
                finish(id, text.toString(), MessageStatus.FAILED, FAILED_MESSAGE, counted[0], null);
                emitter.send(ReplyEventSink.ERROR, failure(ResponseStatus.EXTERNAL_SERVICE_ERROR));
                return;
            }
            Optional<AgentConversationMessage> done = finish(
                    id, text.toString(), MessageStatus.COMPLETED, null, counted[0], asked[0]);
            if (done.isEmpty()) {
                return; // the conversation was deleted meanwhile
            }
            List<ArtifactRefResponse> madeArtifacts = artifacts.ofMessages(List.of(id)).getOrDefault(id, List.of());
            ConversationMessageResponse message =
                    ConversationMessageResponse.from(done.get(), madeFiles, madeArtifacts);
            if (reply.request().memory() != null) {
                message = message.withMemorySuggestions(
                        memories.suggestionsOfMessages(reply.userId(), List.of(id)).getOrDefault(id, List.of()));
            }
            emitter.send(ReplyEventSink.COMPLETED, Map.of("assistantMessage", message));

            // The model sent no title: ask once, after the answer so it is never held back; a failure keeps the temporary one
            if (temporaryTitle[0] != null && !named[0]) {
                try {
                    String suggested = getTitle(reply);
                    if (!suggested.equals(temporaryTitle[0])) {
                        applyTitle(reply, emitter, suggested, temporaryTitle[0]);
                    }
                } catch (RuntimeException e) {
                    log.warn("The title of the reply {} was not suggested: {}", id, e.getMessage());
                }
            }
        } catch (RuntimeException e) {
            log.error("The reply {} broke", id, e);
            finish(id, text.toString(), MessageStatus.FAILED, FAILED_MESSAGE, counted[0], null);
            emitter.send(ReplyEventSink.ERROR, failure(ResponseStatus.INTERNAL_SERVER_ERROR));
        } finally {
            live.remove(id);
            sink.complete();
        }
    }

    /** Saved before the browser hears of it; a failure here does not fail the reply. */
    private MemoryChange changeMemory(PreparedReply reply, Map<String, Object> data, int number) {
        if (number > MAX_MEMORY_CHANGES) {
            return MemoryChange.rejected(null, null, "Too many memory changes in one reply");
        }
        try {
            // only a clear "no" saves without asking
            MemoryService.Reply confirmFor = Boolean.FALSE.equals(data.get("needs_confirmation"))
                    ? null : new MemoryService.Reply(reply.conversationId(), reply.assistantMessageId());
            return memories.apply(reply.userId(), data, confirmFor);
        } catch (RuntimeException e) {
            // the class only: the message of a database error may quote the fact
            log.warn("A memory change of the reply {} was not saved: {}",
                    reply.assistantMessageId(), e.getClass().getSimpleName());
            return MemoryChange.rejected(null, null, "The change could not be saved");
        }
    }

    /** The data of an {@code error} event. */
    private static Map<String, String> failure(ResponseStatus status) {
        return Map.of("code", status.getCode(), "message", FAILED_MESSAGE);
    }

    /**
     * Gives the conversation {@code title} only while the stored title is still {@code mustBe}, so a title the user
     * typed meanwhile stays. The browser is told only when it changed.
     */
    private void applyTitle(PreparedReply reply, Emitter emitter, String title, String mustBe) {
        Integer changed = transaction.execute(s -> conversations.setTitleIfDefault(
                reply.conversationId(), title, mustBe, Instant.now()));
        if (changed != null && changed > 0) {
            events.changed(reply.userId(), reply.conversationId());
            emitter.send(ReplyEventSink.TITLE, Map.of("title", title));
        }
    }

    /** The agent's title, or else the start of the first message; the default title if both are blank. */
    private String getTitle(PreparedReply reply) {
        String firstMessage = reply.userMessage().content();
        Optional<String> suggested = Optional.empty();

        // a first message of only attachments is named from the file names; with no names it keeps the default title
        List<String> attachmentNames = firstMessage.isBlank()
                ? reply.userMessage().attachments().stream().map(AttachmentResponse::fileName).toList()
                : List.of();
        if (firstMessage.isBlank() && attachmentNames.isEmpty()) {
            return AgentConversation.DEFAULT_TITLE;
        }
        try {
            suggested = agent.suggestTitle(reply.userId(), firstMessage, attachmentNames, reply.request().modelId());
        } catch (RuntimeException e) {
            log.warn("No title from the agent: {}", e.getMessage());
        }
        String title = suggested.map(ConversationReplyServiceImpl::oneLine)
                .filter(t -> !t.isEmpty() && !AgentConversation.DEFAULT_TITLE.equalsIgnoreCase(t))
                .orElseGet(() -> oneLine(firstMessage));
        return fitTitle(title);
    }

    /** The title cut to the longest allowed one; the default title when it is empty. */
    private String fitTitle(String title) {
        int max = properties.getMaxTitleLength();
        if (title.length() > max) {
            title = title.substring(0, max - 1).stripTrailing() + "…";
        }
        return title.isEmpty() ? AgentConversation.DEFAULT_TITLE : title;
    }

    private static String oneLine(String text) {
        return text.replaceAll("\\s+", " ").replaceAll("^[\"'“”]+|[\"'“”]+$", "").trim();
    }

    private Optional<AgentConversationMessage> finish(
            UUID id,
            String content,
            MessageStatus status,
            String error,
            TokenCount tokens,
            ObjectNode question
    ) {
        return transaction.execute(s -> {
            if (messages.finish(id, content, status, error, tokens.input(), tokens.output(), Instant.now()) == 0) {
                return Optional.<AgentConversationMessage>empty();
            }
            AgentConversationMessage message = messages.findById(id).orElseThrow();
            UUID replaced = message.getReplacesMessageId();
            if (replaced != null) {
                // one of the two goes: the new one when it failed, else the one it takes the place of
                messages.remove(status == MessageStatus.FAILED ? id : replaced);
            }
            conversations.touch(message.getAgentConversationId(), Instant.now());

            // in this transaction, so a window that hears of the end reads the question too
            if (question != null) {
                message.setQuestion(question);
            }
            conversations.findById(message.getAgentConversationId())
                    .ifPresent(c -> events.changed(c.getUserId(), c.getId()));
            return Optional.of(message);
        });
    }

    @Override
    public int failOrphans() {
        Instant cutoff = Instant.now().minus(properties.getOrphanAfter());
        int failed = 0;
        for (AgentConversationMessage message : messages.findByStatusAndUpdatedAtBefore(MessageStatus.RUNNING, cutoff)) {
            if (!live.contains(message.getId())
                    && finish(message.getId(), message.getContent(), MessageStatus.FAILED, ORPHANED_MESSAGE, TokenCount.NONE, null)
                    .isPresent()) {
                failed++;
            }
        }
        return failed;
    }

    /** The input and output tokens of a reply so far; null is not counted. */
    private record TokenCount(Long input, Long output) {
        static final TokenCount NONE = new TokenCount(null, null);

        /** The counts of a {@code usage} event are cumulative, so the newest one of each wins. */
        TokenCount updatedBy(Map<String, Object> usage) {
            return new TokenCount(
                    usage.get("input_tokens") instanceof Number in ? Long.valueOf(in.longValue()) : input,
                    usage.get("output_tokens") instanceof Number out ? Long.valueOf(out.longValue()) : output);
        }
    }

    /**
     * Sends events while the client listens; after it is gone, the reply goes on unseen, unless the caller asks for
     * the client with {@code requireClient}.
     */
    private static final class Emitter {
        private final ReplyEventSink sink;
        private boolean clientGone;

        Emitter(ReplyEventSink sink) {
            this.sink = sink;
        }

        void send(String event, Object data) {
            if (clientGone) {
                return;
            }
            try {
                sink.send(event, data);
            } catch (IOException | RuntimeException e) {
                clientGone = true;
            }
        }

        void keepalive() {
            if (clientGone) {
                return;
            }
            try {
                sink.keepalive();
            } catch (IOException | RuntimeException e) {
                clientGone = true;
            }
        }

        /** Thrown out of the agent's stream, this cancels the run in the agent. */
        void requireClient() {
            if (clientGone) {
                throw new IllegalStateException("The command line client is gone");
            }
        }
    }
}
