package com.duckutils.core.facade.impl;

import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ForbiddenException;
import com.duckutils.core.dto.auth.UpdateProfileRequest;
import com.duckutils.core.service.GoogleAccessTokenVerifier;
import com.duckutils.core.service.JwtService;
import com.duckutils.usermanagement.entities.User;
import com.duckutils.usermanagement.repositories.RefreshTokenRepository;
import com.duckutils.usermanagement.repositories.RoleRepository;
import com.duckutils.usermanagement.repositories.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class AuthFacadeImplSettingsTest {

    private final UserRepository users = mock(UserRepository.class);
    private final RefreshTokenRepository tokens = mock(RefreshTokenRepository.class);
    private final JwtService jwt = mock(JwtService.class);
    private final AuthFacadeImpl facade = new AuthFacadeImpl(
            users,
            mock(RoleRepository.class),
            tokens,
            mock(PasswordEncoder.class),
            jwt,
            mock(AuthenticationManager.class),
            mock(GoogleAccessTokenVerifier.class));

    @Test
    void trimsTheNamesAndClearsABlankLastName() {
        User user = User.builder()
                .email("a@example.invalid")
                .lastName("Old")
                .build();
        when(users.findByEmailWithRoles("a@example.invalid")).thenReturn(Optional.of(user));

        var changed = facade.updateProfile("a@example.invalid", new UpdateProfileRequest("  Ann ", "  "));

        assertThat(changed.getFirstName()).isEqualTo("Ann");
        assertThat(changed.getLastName()).isNull();
        verify(users).save(user);
    }

    @Test
    void refusesAMissingFirstNameAndNamesThatAreTooLong() {
        for (var request : new UpdateProfileRequest[] {
                new UpdateProfileRequest(null, "x"),
                new UpdateProfileRequest("   ", "x"),
                new UpdateProfileRequest("x".repeat(101), ""),
                new UpdateProfileRequest("x", "y".repeat(101))}) {
            assertThatThrownBy(() -> facade.updateProfile("a@example.invalid", request))
                    .isInstanceOf(ApiException.class);
        }
        verifyNoInteractions(users);
    }

    @Test
    void endsEveryTokenOfTheUser() {
        UUID userId = UUID.randomUUID();

        facade.logoutAll(userId, "own");

        verify(tokens, times(2)).endAllUserTokens(eq(userId), any());
    }

    @Test
    void refusesToEndTheSessionsOfAnImpersonatedUser() {
        when(jwt.extractImpersonator("admin")).thenReturn(UUID.randomUUID());

        assertThatThrownBy(() -> facade.logoutAll(UUID.randomUUID(), "admin"))
                .isInstanceOf(ForbiddenException.class);
        verify(tokens, never()).endAllUserTokens(any(), any());
    }
}
