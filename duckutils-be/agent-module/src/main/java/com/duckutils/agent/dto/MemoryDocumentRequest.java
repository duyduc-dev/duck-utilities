package com.duckutils.agent.dto;

/** A new document, or the fields of one to change: null keeps a field. */
public record MemoryDocumentRequest(String category, String title, String description, String content) {

    /** The text is private: never in a log. */
    @Override
    public String toString() {
        return "MemoryDocumentRequest[category=" + category + "]";
    }
}
