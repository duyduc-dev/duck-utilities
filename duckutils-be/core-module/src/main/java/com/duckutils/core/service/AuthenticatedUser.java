package com.duckutils.core.service;

import lombok.EqualsAndHashCode;
import lombok.Getter;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.userdetails.User;

import java.util.Collection;
import java.util.UUID;

/** The signed-in user of a request: Spring's user plus the user id. */
@Getter
@EqualsAndHashCode(callSuper = true)
public class AuthenticatedUser extends User {

    private final UUID id;

    public AuthenticatedUser(
            UUID id,
            String email,
            String passwordHash,
            boolean enabled,
            Collection<? extends GrantedAuthority> authorities
    ) {
        super(email, passwordHash, enabled, true, true, true, authorities);
        this.id = id;
    }
}
