package com.duckutils.agent.dto;

/** {@code mode} is edit or import. */
public record MemoryEditRequest(String instruction, String mode) {

    /** The text is private: never in a log. */
    @Override
    public String toString() {
        return "MemoryEditRequest[mode=" + mode + "]";
    }
}
