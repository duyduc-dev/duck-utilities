package com.duckutils.core.facade.impl;

import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.core.dto.auth.GoogleLoginRequest;
import com.duckutils.core.dto.auth.TokenResponse;
import com.duckutils.core.service.GoogleAccessTokenVerifier;
import com.duckutils.core.service.GoogleAccessTokenVerifier.GoogleIdentity;
import com.duckutils.core.service.GoogleAccessTokenVerifier.GoogleUnavailableException;
import com.duckutils.core.service.GoogleAccessTokenVerifier.InvalidGoogleTokenException;
import com.duckutils.core.service.JwtService;
import com.duckutils.usermanagement.entities.Role;
import com.duckutils.usermanagement.entities.User;
import com.duckutils.usermanagement.repositories.RefreshTokenRepository;
import com.duckutils.usermanagement.repositories.RoleRepository;
import com.duckutils.usermanagement.repositories.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.HashSet;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class AuthFacadeImplGoogleTest {

    @Mock UserRepository users;
    @Mock RoleRepository roles;
    @Mock RefreshTokenRepository refreshTokens;
    @Mock PasswordEncoder passwordEncoder;
    @Mock JwtService jwt;
    @Mock AuthenticationManager authenticationManager;
    @Mock GoogleAccessTokenVerifier google;

    AuthFacadeImpl facade;
    final GoogleIdentity identity = new GoogleIdentity(
            "sub-1", "ann@example.com", "Ann", "Lee", "https://lh3.example/photo.png");
    final GoogleLoginRequest request = new GoogleLoginRequest("access-token");

    @BeforeEach
    void setUp() {
        facade = new AuthFacadeImpl(users, roles, refreshTokens, passwordEncoder, jwt, authenticationManager, google);
        when(google.isConfigured()).thenReturn(true);
        when(google.verify("access-token")).thenReturn(identity);
        when(jwt.generateAccessToken(any())).thenReturn("access");
        when(jwt.generateRefreshToken(any())).thenReturn("refresh");
        when(jwt.getExpiration()).thenReturn(86_400_000L);
        when(jwt.getRefreshExpiration()).thenReturn(604_800_000L);
        when(users.findByGoogleSubWithRoles(anyString())).thenReturn(Optional.empty());
        when(users.findByEmailIgnoreCaseWithRoles(anyString())).thenReturn(Optional.empty());
        when(users.saveAndFlush(any(User.class))).thenAnswer(call -> call.getArgument(0));
        Role role = new Role();
        role.setName("ROLE_USER");
        when(roles.findByName("ROLE_USER")).thenReturn(Optional.of(role));
    }

    private User existing(String email, String sub, boolean active) {
        return User.builder().id(UUID.randomUUID()).email(email).passwordHash("hash").googleSub(sub)
                .isActive(active).emailVerified(false).roles(new HashSet<>(Set.of())).build();
    }

    @Test
    void aNewGoogleUserIsCreatedActiveVerifiedAndWithoutAPassword() {
        TokenResponse tokens = facade.loginWithGoogle(request);

        var saved = ArgumentCaptor.forClass(User.class);
        verify(users).saveAndFlush(saved.capture());
        User user = saved.getValue();
        assertThat(user.getEmail()).isEqualTo("ann@example.com");
        assertThat(user.getGoogleSub()).isEqualTo("sub-1");
        assertThat(user.getPasswordHash()).isNull();
        assertThat(user.getFirstName()).isEqualTo("Ann");
        assertThat(user.getLastName()).isEqualTo("Lee");
        assertThat(user.getAvatarUrl()).isEqualTo("https://lh3.example/photo.png");
        assertThat(user.getIsActive()).isTrue();
        assertThat(user.getEmailVerified()).isTrue();
        assertThat(user.getRoles()).extracting(Role::getName).containsExactly("ROLE_USER");
        assertThat(user.getLastLoginAt()).isNotNull();
        assertThat(tokens.getAccessToken()).isEqualTo("access");
        assertThat(tokens.getRefreshToken()).isEqualTo("refresh");
        assertThat(tokens.getTokenType()).isEqualTo("Bearer");
        assertThat(tokens.getExpiresIn()).isEqualTo(86_400L);
        verify(refreshTokens).save(any());
    }

    @Test
    void anExistingEmailIsLinkedToTheGoogleAccountAndVerified() {
        User ann = existing("Ann@Example.com", null, true);
        when(users.findByEmailIgnoreCaseWithRoles("ann@example.com")).thenReturn(Optional.of(ann));

        facade.loginWithGoogle(request);

        assertThat(ann.getGoogleSub()).isEqualTo("sub-1");
        assertThat(ann.getEmailVerified()).isTrue();
        assertThat(ann.getPasswordHash()).isEqualTo("hash"); // the password still works
        assertThat(ann.getLastLoginAt()).isNotNull();
        verify(users, never()).saveAndFlush(any(User.class));
        verify(users).save(ann);
    }

    @Test
    void aGoogleSignInKeepsAnUploadedAvatar() {
        User ann = existing("ann@example.com", "sub-1", true);
        ann.setAvatarUrl("/api/v1/avatars/0b0e4f0e-0000-0000-0000-000000000000");
        when(users.findByGoogleSubWithRoles("sub-1")).thenReturn(Optional.of(ann));

        facade.loginWithGoogle(request);

        assertThat(ann.getAvatarUrl()).isEqualTo("/api/v1/avatars/0b0e4f0e-0000-0000-0000-000000000000");
    }

    @Test
    void anExistingGoogleSubLogsInEvenWhenTheEmailChanged() {
        User ann = existing("old@example.com", "sub-1", true);
        when(users.findByGoogleSubWithRoles("sub-1")).thenReturn(Optional.of(ann));

        facade.loginWithGoogle(request);

        assertThat(ann.getEmail()).isEqualTo("old@example.com");
        verify(users, never()).findByEmailIgnoreCaseWithRoles(anyString());
        verify(users, never()).saveAndFlush(any(User.class));
        verify(users).save(ann);
        verify(refreshTokens).save(any());
    }

    @Test
    void anInactiveUserIsRejectedLikeInPasswordLogin() {
        User ann = existing("ann@example.com", "sub-1", false);
        when(users.findByGoogleSubWithRoles("sub-1")).thenReturn(Optional.of(ann));

        assertThatThrownBy(() -> facade.loginWithGoogle(request))
                .isInstanceOfSatisfying(ApiException.class,
                        e -> assertThat(e.getResponseStatus()).isEqualTo(ResponseStatus.ACCOUNT_DISABLED));
        verify(refreshTokens, never()).save(any());
        assertThat(ann.getLastLoginAt()).isNull();
    }

    @Test
    void anInactiveUserFoundByEmailIsRejectedToo() {
        when(users.findByEmailIgnoreCaseWithRoles("ann@example.com"))
                .thenReturn(Optional.of(existing("ann@example.com", null, false)));

        assertThatThrownBy(() -> facade.loginWithGoogle(request))
                .isInstanceOfSatisfying(ApiException.class,
                        e -> assertThat(e.getResponseStatus()).isEqualTo(ResponseStatus.ACCOUNT_DISABLED));
        verify(refreshTokens, never()).save(any());
    }

    @Test
    void anEmailLinkedToAnotherGoogleAccountIsNotTakenOver() {
        when(users.findByEmailIgnoreCaseWithRoles("ann@example.com"))
                .thenReturn(Optional.of(existing("ann@example.com", "another-sub", true)));

        assertThatThrownBy(() -> facade.loginWithGoogle(request))
                .isInstanceOfSatisfying(ApiException.class,
                        e -> assertThat(e.getResponseStatus()).isEqualTo(ResponseStatus.UNAUTHORIZED));
        verify(refreshTokens, never()).save(any());
    }

    @Test
    void anInvalidTokenIsA401WithAGenericMessage() {
        when(google.verify("access-token")).thenThrow(new InvalidGoogleTokenException("wrong audience"));

        assertThatThrownBy(() -> facade.loginWithGoogle(request))
                .isInstanceOfSatisfying(ApiException.class, e -> {
                    assertThat(e.getResponseStatus()).isEqualTo(ResponseStatus.UNAUTHORIZED);
                    assertThat(e.getMessage()).isEqualTo("Google sign-in failed").doesNotContain("audience");
                });
        verify(users, never()).saveAndFlush(any(User.class));
    }

    @Test
    void googleOutOfReachIsA503NotAFailedSignIn() {
        when(google.verify("access-token")).thenThrow(new GoogleUnavailableException("tokeninfo answered 500"));

        assertThatThrownBy(() -> facade.loginWithGoogle(request))
                .isInstanceOfSatisfying(ApiException.class,
                        e -> assertThat(e.getResponseStatus()).isEqualTo(ResponseStatus.SERVICE_UNAVAILABLE));
        verify(users, never()).saveAndFlush(any(User.class));
        verify(refreshTokens, never()).save(any());
    }

    @Test
    void withoutAClientIdTheAnswerIs503() {
        when(google.isConfigured()).thenReturn(false);

        assertThatThrownBy(() -> facade.loginWithGoogle(request))
                .isInstanceOfSatisfying(ApiException.class, e -> {
                    assertThat(e.getResponseStatus()).isEqualTo(ResponseStatus.SERVICE_UNAVAILABLE);
                    assertThat(e.getMessage()).isEqualTo("Google login is not configured");
                });
        verify(google, never()).verify(anyString());
    }
}
