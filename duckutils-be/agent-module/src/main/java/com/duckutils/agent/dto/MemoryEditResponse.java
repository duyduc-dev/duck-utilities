package com.duckutils.agent.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;
import java.util.UUID;

public record MemoryEditResponse(List<Change> changes) {

    /** {@code action} is add, update, delete or rejected; {@code reason} is only there for rejected. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Change(String action, UUID id, String title, String reason) {

        @Override
        public String toString() {
            return "Change[action=" + action + ", id=" + id + "]";
        }
    }
}
