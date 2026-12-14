package com.duckutils.agent.services.impl;

import com.duckutils.agent.client.ConversationAgent;
import com.duckutils.agent.dto.AgentMemory;
import com.duckutils.agent.dto.MemoryChange;
import com.duckutils.agent.dto.MemoryEditRequest;
import com.duckutils.agent.dto.MemoryEditResponse;
import com.duckutils.agent.dto.MemoryEditResult;
import com.duckutils.agent.exception.AgentCallException;
import com.duckutils.agent.services.MemoryEditService;
import com.duckutils.agent.services.MemoryService;
import com.duckutils.agent.services.UsageLimitService;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Not transactional on purpose: the model call takes long, and each change is saved on its own. */
@Service
@Slf4j
@RequiredArgsConstructor
public class MemoryEditServiceImpl implements MemoryEditService {

    static final int MAX_INSTRUCTION = 20_000;

    private final MemoryService memories;
    private final ConversationAgent agent;
    private final UsageLimitService usageLimits;

    @Override
    public MemoryEditResponse edit(UUID userId, MemoryEditRequest request) {
        String instruction = request.instruction() == null ? "" : request.instruction().strip();
        if (instruction.isEmpty() || instruction.length() > MAX_INSTRUCTION) {
            throw new ApiException(ResponseStatus.BAD_REQUEST,
                    "instruction: 1 to " + MAX_INSTRUCTION + " characters are required");
        }
        boolean isImport = "import".equals(request.mode());
        if (!isImport && !"edit".equals(request.mode())) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, "mode: edit or import");
        }
        usageLimits.requireAllowed(userId);

        AgentMemory memory = memories.forReply(userId);
        MemoryEditResult result;
        try {
            result = agent.editMemory(userId, instruction, request.mode(), memory);
        } catch (AgentCallException e) {
            throw new ApiException(ResponseStatus.EXTERNAL_SERVICE_ERROR, "The assistant could not change the memory");
        }
        usageLimits.record(userId, result.inputTokens() + result.outputTokens());

        List<MemoryEditResponse.Change> changes = new ArrayList<>();
        for (Map<String, Object> operation : result.operations()) {
            MemoryChange change = apply(userId, operation, isImport);
            changes.add(new MemoryEditResponse.Change(change.action(), change.id(), change.title(), change.reason()));
        }
        return new MemoryEditResponse(changes);
    }

    private MemoryChange apply(UUID userId, Map<String, Object> operation, boolean isImport) {
        // imported text is someone else's words: it must not be able to remove what is there
        if (isImport && "delete".equals(operation.get("action"))) {
            return MemoryChange.rejected(null, null, "An import does not delete memory");
        }
        try {
            return memories.apply(userId, operation, null);
        } catch (RuntimeException e) {
            // the class only: the message of a database error may quote the memory
            log.warn("A memory change was not saved: {}", e.getClass().getSimpleName());
            return MemoryChange.rejected(null, null, "The change could not be saved");
        }
    }
}
