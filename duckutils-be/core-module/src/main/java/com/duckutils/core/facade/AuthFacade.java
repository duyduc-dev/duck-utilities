package com.duckutils.core.facade;

import com.duckutils.core.dto.auth.RegisterRequest;
import com.duckutils.core.dto.auth.LoginRequest;
import com.duckutils.core.dto.auth.TokenResponse;

public interface AuthFacade {
    TokenResponse register(RegisterRequest request);
    TokenResponse login(LoginRequest request);
    TokenResponse refreshToken(String refreshToken);
    void logout(String refreshToken);
}