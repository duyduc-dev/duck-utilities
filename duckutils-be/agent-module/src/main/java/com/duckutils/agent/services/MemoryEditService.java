package com.duckutils.agent.services;

import com.duckutils.agent.dto.MemoryEditRequest;
import com.duckutils.agent.dto.MemoryEditResponse;

import java.util.UUID;

/** Changes the memory as an instruction of the user says, or takes in text they import. */
public interface MemoryEditService {

    MemoryEditResponse edit(UUID userId, MemoryEditRequest request);
}
