package com.duckutils.core.facade.impl;

import com.duckutils.common.exceptions.ApiException;
import com.duckutils.core.service.GoogleAccessTokenVerifier;
import com.duckutils.core.service.JwtService;
import com.duckutils.usermanagement.entities.RefreshToken;
import com.duckutils.usermanagement.entities.User;
import com.duckutils.usermanagement.repositories.RefreshTokenRepository;
import com.duckutils.usermanagement.repositories.RoleRepository;
import com.duckutils.usermanagement.repositories.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class AuthFacadeImplRefreshTest {

    private static final Duration WEEK = Duration.ofDays(7);

    @Mock UserRepository users;
    @Mock RoleRepository roles;
    @Mock RefreshTokenRepository refreshTokens;
    @Mock PasswordEncoder passwordEncoder;
    @Mock JwtService jwt;
    @Mock AuthenticationManager authenticationManager;
    @Mock GoogleAccessTokenVerifier google;

    /** The refresh_tokens table. */
    private final List<RefreshToken> stored = new ArrayList<>();
    private final User user = User.builder().id(UUID.randomUUID()).email("a@example.invalid").isActive(true).build();
    private AuthFacadeImpl facade;
    private int issued;

    @BeforeEach
    void setUp() {
        facade = new AuthFacadeImpl(users, roles, refreshTokens, passwordEncoder, jwt, authenticationManager, google);
        when(jwt.generateAccessToken(any())).thenReturn("access");
        when(jwt.generateRefreshToken(any())).thenAnswer(call -> "refresh-" + ++issued);
        when(jwt.getExpiration()).thenReturn(86_400_000L);
        when(jwt.getRefreshExpiration()).thenReturn(WEEK.toMillis());
        when(jwt.getRefreshGrace()).thenReturn(Duration.ofSeconds(60));
        when(refreshTokens.findByToken(anyString())).thenAnswer(call -> find(call.getArgument(0)));
        when(refreshTokens.findByTokenForUpdate(anyString())).thenAnswer(call -> find(call.getArgument(0)));
        when(refreshTokens.findByRotatedFrom(any())).thenAnswer(call -> stored.stream()
                .filter(token -> call.getArgument(0).equals(token.getRotatedFrom()))
                .toList());
        when(refreshTokens.save(any())).thenAnswer(call -> {
            RefreshToken token = call.getArgument(0);
            if (token.getId() == null) {
                token.setId(UUID.randomUUID());
                stored.add(token);
            }
            return token;
        });
        // signed in two days ago
        stored.add(RefreshToken.builder().id(UUID.randomUUID()).user(user).token("first")
                .expiresAt(Instant.now().plus(Duration.ofDays(5))).build());
    }

    private Optional<RefreshToken> find(String value) {
        return stored.stream().filter(token -> token.getToken().equals(value)).findFirst();
    }

    private String refresh(String token) {
        return facade.refreshToken(token).getRefreshToken();
    }

    private void assertRefused(String token) {
        assertThatThrownBy(() -> facade.refreshToken(token)).isInstanceOf(ApiException.class);
    }

    @Test
    void aRefreshStartsTheSevenDaysAgain() {
        String next = refresh("first");

        assertThat(find(next).orElseThrow().getExpiresAt())
                .isAfter(Instant.now().plus(WEEK).minusSeconds(60));
    }

    @Test
    void theSameTokenWorksAgainWhenTheAnswerWasLost() {
        refresh("first");
        Instant firstExchange = find("first").orElseThrow().getRotatedAt();

        String retried = refresh("first");

        assertThat(find("first").orElseThrow().getRotatedAt()).isEqualTo(firstExchange);
        assertThat(refresh(retried)).isNotBlank();
    }

    @Test
    void anOldTokenIsRefusedAfterTheWindow() {
        refresh("first");
        find("first").orElseThrow().setRotatedAt(Instant.now().minusSeconds(61));

        assertRefused("first");
    }

    @Test
    void anOldTokenIsRefusedOnceItsSuccessorWasUsed() {
        refresh(refresh("first"));

        assertRefused("first");
    }

    @Test
    void logoutEndsTheTokenAndTheOneItReplaced() {
        String next = refresh("first");

        facade.logout(next);

        assertRefused(next);
        assertRefused("first");
    }

    @Test
    void logoutWithTheOldTokenEndsWhatItWasExchangedFor() {
        String next = refresh("first");
        String retried = refresh("first");

        facade.logout("first");

        assertRefused("first");
        assertRefused(next);
        assertRefused(retried);
    }

    @Test
    void aLoggedOutTokenGetsNoGrace() {
        facade.logout("first");

        assertRefused("first");
    }

    @Test
    void aDisabledAccountGetsNoGrace() {
        refresh("first");
        user.setIsActive(false);

        assertRefused("first");
    }
}
