package com.duckutils.core.dto.admin;

/** Every field is optional. {@code query} matches the email and the name. */
public record UserFilter(String query, Boolean active, String role) {
}
