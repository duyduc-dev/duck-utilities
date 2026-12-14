package com.duckutils.core.dto.auth;

/** Both are trimmed; {@code firstName} is required, a blank {@code lastName} clears it. At most 100 characters each. */
public record UpdateProfileRequest(String firstName, String lastName) {
}
