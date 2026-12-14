package com.duckutils.core.facade;

import com.duckutils.core.dto.auth.RegisterRequest;
import com.duckutils.core.dto.auth.GoogleLoginRequest;
import com.duckutils.core.dto.auth.LoginRequest;
import com.duckutils.core.dto.auth.TokenResponse;
import com.duckutils.core.dto.auth.UserResponse;
import com.duckutils.core.dto.auth.UpdateProfileRequest;

import java.util.UUID;

public interface AuthFacade {
    TokenResponse register(RegisterRequest request);
    TokenResponse login(LoginRequest request);
    TokenResponse loginWithGoogle(GoogleLoginRequest request);
    TokenResponse refreshToken(String refreshToken);
    void logout(String refreshToken);
    UserResponse getUser(String email);

    /** Changes the name of the user; the answer is that of {@link #getUser}. */
    UserResponse updateProfile(String email, UpdateProfileRequest request);

    /**
     * Ends every session of the user: no refresh token of theirs works any more. Refused when
     * {@code accessToken} is that of an admin signed in as the user.
     */
    void logoutAll(UUID userId, String accessToken);
}