package com.duckutils.core.service;

import com.duckutils.usermanagement.entities.Role;
import com.duckutils.usermanagement.entities.User;
import com.duckutils.usermanagement.repositories.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** A user who signed up with Google has no password hash: a password login must fail like a wrong password. */
class PasswordLoginOfGoogleOnlyUserTest {

    @Test
    void aNullPasswordHashIsABadCredentialsFailureNotACrash() {
        Role role = new Role();
        role.setName("ROLE_USER");
        User googleOnly = User.builder().id(UUID.randomUUID()).email("ann@example.com").googleSub("sub-1")
                .passwordHash(null).isActive(true).roles(Set.of(role)).build();
        UserRepository users = mock(UserRepository.class);
        when(users.findByEmailWithRoles("ann@example.com")).thenReturn(Optional.of(googleOnly));
        DaoAuthenticationProvider provider = new DaoAuthenticationProvider();
        provider.setUserDetailsService(new UserDetailsServiceImpl(users));
        provider.setPasswordEncoder(new BCryptPasswordEncoder(4));

        for (String attempt : new String[]{"", "password", "null", "{noop}x"}) {
            assertThatThrownBy(() -> provider.authenticate(
                    new UsernamePasswordAuthenticationToken("ann@example.com", attempt)))
                    .isInstanceOf(BadCredentialsException.class);
        }
    }

    @Test
    void theUserDetailsOfAGoogleOnlyUserCanBeBuilt() {
        User googleOnly = User.builder().id(UUID.randomUUID()).email("ann@example.com").googleSub("sub-1")
                .passwordHash(null).isActive(true).roles(Set.of()).build();
        UserRepository users = mock(UserRepository.class);
        when(users.findByEmailWithRoles("ann@example.com")).thenReturn(Optional.of(googleOnly));

        var details = new UserDetailsServiceImpl(users).loadUserByUsername("ann@example.com");

        assertThat(details.isEnabled()).isTrue();
        assertThat(details.getPassword()).isEmpty();
    }
}
