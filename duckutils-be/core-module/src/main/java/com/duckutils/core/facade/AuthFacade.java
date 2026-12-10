package com.duckutils.core.facade;

import com.duckutils.core.dto.auth.RegisterRequest;
import com.duckutils.core.dto.auth.GoogleLoginRequest;
import com.duckutils.core.dto.auth.LoginRequest;
import com.duckutils.core.dto.auth.TokenResponse;
import com.duckutils.core.dto.auth.UserResponse;

public interface AuthFacade {
    TokenResponse register(RegisterRequest request);
    TokenResponse login(LoginRequest request);
    TokenResponse loginWithGoogle(GoogleLoginRequest request);
    TokenResponse refreshToken(String refreshToken);
    void logout(String refreshToken);
    UserResponse getUser(String email);
}