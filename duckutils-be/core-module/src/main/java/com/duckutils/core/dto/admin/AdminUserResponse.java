package com.duckutils.core.dto.admin;

import com.duckutils.usermanagement.entities.Role;
import com.duckutils.usermanagement.entities.User;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record AdminUserResponse(
        UUID id,
        String email,
        String firstName,
        String lastName,
        String avatarUrl,
        boolean active,
        boolean emailVerified,
        boolean googleLinked,
        List<String> roles,
        Instant lastLoginAt,
        Instant createdAt
) {

    public static AdminUserResponse from(User user) {
        return new AdminUserResponse(
                user.getId(),
                user.getEmail(),
                user.getFirstName(),
                user.getLastName(),
                user.getAvatarUrl(),
                Boolean.TRUE.equals(user.getIsActive()),
                Boolean.TRUE.equals(user.getEmailVerified()),
                user.getGoogleSub() != null,
                user.getRoles().stream().map(Role::getName).sorted().toList(),
                user.getLastLoginAt(),
                user.getCreatedAt());
    }
}
