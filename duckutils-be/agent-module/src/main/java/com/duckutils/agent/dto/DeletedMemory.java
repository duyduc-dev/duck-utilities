package com.duckutils.agent.dto;

import java.time.Instant;
import java.util.UUID;

/** A document that was deleted and can still be restored from its versions. */
public record DeletedMemory(UUID id, String title, String category, Instant deletedAt) {

    @Override
    public String toString() {
        return "DeletedMemory[id=" + id + "]";
    }
}
