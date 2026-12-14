package com.duckutils.agent.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.UUID;

/** The {@code memory} event the browser gets. {@code action} is add, update, delete or rejected. With
 * {@code pending} nothing is saved yet: the user is asked first. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record MemoryChange(
        String action,
        UUID id,
        UUID suggestionId,
        String category,
        String title,
        String description,
        String content,
        Version previous,
        boolean pending,
        String reason
) {

    /** A document as it was before an update or a delete. */
    public record Version(String category, String title, String description, String content) {

        @Override
        public String toString() {
            return "Version[category=" + category + "]";
        }
    }

    public static MemoryChange rejected(UUID id, String title, String reason) {
        return new MemoryChange("rejected", id, null, null, title, null, null, null, false, reason);
    }

    /** The text is private: never in a log. */
    @Override
    public String toString() {
        return "MemoryChange[action=" + action + ", id=" + id + ", pending=" + pending + "]";
    }
}
