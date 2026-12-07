package com.duckutils.core.facade.impl;

import com.duckutils.common.exceptions.ResourceAlreadyExistsException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.duckutils.core.dto.auth.LoginRequest;
import com.duckutils.core.dto.auth.RegisterRequest;
import com.duckutils.core.dto.auth.TokenResponse;
import com.duckutils.core.facade.AuthFacade;
import com.duckutils.usermanagement.entities.RefreshToken;
import com.duckutils.usermanagement.entities.Role;
import com.duckutils.usermanagement.entities.User;
import com.duckutils.usermanagement.repositories.RefreshTokenRepository;
import com.duckutils.usermanagement.repositories.RoleRepository;
import com.duckutils.usermanagement.repositories.UserRepository;
import com.duckutils.usermanagement.services.JwtService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class AuthFacadeImpl implements AuthFacade {

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final AuthenticationManager authenticationManager;

    @Override
    @Transactional
    public TokenResponse register(RegisterRequest request) {
        if (userRepository.existsByEmail(request.getEmail())) {
            throw new ResourceAlreadyExistsException("Email already registered");
        }

        Role userRole = roleRepository.findByName("ROLE_USER")
                .orElseThrow(() -> new ResourceNotFoundException("Default role not found"));

        User user = User.builder()
                .email(request.getEmail())
                .passwordHash(passwordEncoder.encode(request.getPassword()))
                .firstName(request.getFirstName())
                .lastName(request.getLastName())
                .isActive(true)
                .emailVerified(false)
                .roles(Set.of(userRole))
                .build();

        user = userRepository.save(user);
        log.info("Registered new user: {}", user.getEmail());

        return generateTokenResponse(user);
    }

    @Override
    @Transactional
    public TokenResponse login(LoginRequest request) {
        Authentication authentication = authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(request.getEmail(), request.getPassword())
        );

        User user = (User) authentication.getPrincipal();

        if (!user.getIsActive()) {
            throw new com.duckutils.common.exceptions.ApiException(
                com.duckutils.common.dto.response.ResponseStatus.ACCOUNT_DISABLED, "Account is disabled");
        }

        user.setLastLoginAt(Instant.now());
        userRepository.save(user);

        log.info("User logged in: {}", user.getEmail());
        return generateTokenResponse(user);
    }

    @Override
    @Transactional
    public TokenResponse refreshToken(String refreshToken) {
        RefreshToken refreshTokenEntity = refreshTokenRepository.findByToken(refreshToken)
                .orElseThrow(() -> new com.duckutils.common.exceptions.ApiException(
                    com.duckutils.common.dto.response.ResponseStatus.INVALID_REFRESH_TOKEN, "Invalid refresh token"));

        if (!refreshTokenEntity.isValid()) {
            throw new com.duckutils.common.exceptions.ApiException(
                com.duckutils.common.dto.response.ResponseStatus.TOKEN_EXPIRED, "Refresh token expired or revoked");
        }

        User user = refreshTokenEntity.getUser();
        if (!user.getIsActive()) {
            throw new com.duckutils.common.exceptions.ApiException(
                com.duckutils.common.dto.response.ResponseStatus.ACCOUNT_DISABLED, "Account is disabled");
        }

        // Revoke old refresh token
        refreshTokenEntity.setRevokedAt(Instant.now());
        refreshTokenRepository.save(refreshTokenEntity);

        log.info("Refreshed token for user: {}", user.getEmail());
        return generateTokenResponse(user);
    }

    @Override
    @Transactional
    public void logout(String refreshToken) {
        refreshTokenRepository.findByToken(refreshToken).ifPresent(rt -> {
            rt.setRevokedAt(Instant.now());
            refreshTokenRepository.save(rt);
        });
    }

    private TokenResponse generateTokenResponse(User user) {
        String accessToken = jwtService.generateAccessToken(user);
        String refreshToken = jwtService.generateRefreshToken(user);

        RefreshToken refreshTokenEntity = RefreshToken.builder()
                .user(user)
                .token(refreshToken)
                .expiresAt(Instant.now().plusMillis(jwtService.getRefreshExpiration()))
                .build();
        refreshTokenRepository.save(refreshTokenEntity);

        return TokenResponse.builder()
                .accessToken(accessToken)
                .refreshToken(refreshToken)
                .expiresIn(jwtService.getExpiration() / 1000)
                .build();
    }
}