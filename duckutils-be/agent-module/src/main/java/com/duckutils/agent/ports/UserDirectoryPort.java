package com.duckutils.agent.ports;

import java.util.UUID;

/** The users of the application, as far as agent features need them. */
public interface UserDirectoryPort {

    /** Throws {@code ResourceNotFoundException} when no user has this email. */
    UUID idByEmail(String email);
}
