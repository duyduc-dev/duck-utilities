package com.duckutils.agent.services.impl;

import com.duckutils.agent.client.ConversationAgent;
import com.duckutils.agent.dto.ArtifactRefResponse;
import com.duckutils.agent.dto.ConversationMessageResponse;
import com.duckutils.agent.dto.ConversationResponse;
import com.duckutils.agent.dto.ConversationSummaryResponse;
import com.duckutils.agent.dto.AttachmentView;
import com.duckutils.agent.dto.ModelResponse;
import com.duckutils.agent.entities.AgentConversation;
import com.duckutils.agent.entities.AgentConversationMessage;
import com.duckutils.agent.repositories.AgentConversationMessageRepository;
import com.duckutils.agent.repositories.AgentConversationRepository;
import com.duckutils.agent.services.ArtifactService;
import com.duckutils.agent.services.ConversationAttachmentService;
import com.duckutils.agent.services.ConversationService;
import com.duckutils.agent.exception.AgentCallException;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ConversationServiceImpl implements ConversationService {

    private final AgentConversationRepository conversations;
    private final AgentConversationMessageRepository messages;
    private final ConversationAgent agent;
    private final ConversationAttachmentService attachments;
    private final ArtifactService artifacts;

    @Override
    @Transactional
    public ConversationSummaryResponse create(UUID userId) {
        AgentConversation conversation = new AgentConversation();
        conversation.setId(UUID.randomUUID());
        conversation.setUserId(userId);
        return ConversationSummaryResponse.from(conversations.saveAndFlush(conversation));
    }

    @Override
    @Transactional(readOnly = true)
    public List<ConversationSummaryResponse> list(UUID userId, String query) {
        List<AgentConversation> found = query == null || query.isBlank()
                ? conversations.findByUserIdOrderByUpdatedAtDesc(userId)
                : conversations.searchByTitle(userId, likePattern(query.trim()));
        return found.stream().map(ConversationSummaryResponse::from).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public ConversationResponse get(UUID userId, UUID id) {
        return withMessages(find(userId, id));
    }

    @Override
    @Transactional(readOnly = true)
    public ConversationResponse getForAdmin(UUID id) {
        return withMessages(conversations.findById(id).orElseThrow(
                () -> new ResourceNotFoundException("Conversation not found")));
    }

    private ConversationResponse withMessages(AgentConversation conversation) {
        List<AgentConversationMessage> saved = messages.findByAgentConversationIdOrderBySeqAsc(conversation.getId());
        Map<UUID, List<AttachmentView>> files = attachments.ofMessages(saved.stream()
                .map(AgentConversationMessage::getId)
                .toList());
        Map<UUID, List<ArtifactRefResponse>> made = artifacts.ofMessages(saved.stream()
                .map(AgentConversationMessage::getId)
                .toList());
        List<ConversationMessageResponse> thread = saved.stream()
                .map(message -> ConversationMessageResponse.from(message,
                        files.getOrDefault(message.getId(), List.of()).stream().map(AttachmentView::info).toList(),
                        made.getOrDefault(message.getId(), List.of())))
                .toList();
        return new ConversationResponse(conversation.getId(), conversation.getTitle(), thread);
    }

    @Override
    @Transactional
    public ConversationSummaryResponse rename(UUID userId, UUID id, String title) {
        AgentConversation conversation = find(userId, id);
        conversation.setTitle(title.trim());
        return ConversationSummaryResponse.from(conversations.saveAndFlush(conversation));
    }

    @Override
    @Transactional
    public void delete(UUID userId, UUID id) {
        conversations.delete(find(userId, id)); // the messages go with it (ON DELETE CASCADE)
    }

    @Override
    public List<ModelResponse> listModels(UUID userId) {
        try {
            return agent.listModels(userId);
        } catch (AgentCallException e) {
            throw new ApiException(ResponseStatus.EXTERNAL_SERVICE_ERROR, "The models are not available right now");
        }
    }

    private AgentConversation find(UUID userId, UUID id) {
        return conversations.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversation not found"));
    }

    /** A LIKE pattern for "contains", with the user's own % and _ taken literally. */
    static String likePattern(String query) {
        String escaped = query.toLowerCase(Locale.ROOT)
                .replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_");
        return "%" + escaped + "%";
    }
}
