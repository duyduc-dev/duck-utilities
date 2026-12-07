package com.duckutils.core.facade.impl;

import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.common.exceptions.ResourceAlreadyExistsException;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.duckutils.core.dto.auth.LoginRequest;
import com.duckutils.core.dto.auth.RegisterRequest;
import com.duckutils.core.dto.auth.TokenResponse;
import com.duckutils.core.dto.auth.UserResponse;
import com.duckutils.core.facade.AuthFacade;
import com.duckutils.usermanagement.entities.RefreshToken;
import com.duckutils.usermanagement.entities.Role;
import com.duckutils.usermanagement.entities.User;
import com.duckutils.usermanagement.repositories.RefreshTokenRepository;
import com.duckutils.usermanagement.repositories.RoleRepository;
import com.duckutils.usermanagement.repositories.UserRepository;
import com.duckutils.core.service.JwtService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.HashSet;
import java.util.Set;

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
            throw emailAlreadyRegistered();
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
                .roles(new HashSet<>(Set.of(userRole)))
                .build();

        try {
            user = userRepository.saveAndFlush(user);
        } catch (DataIntegrityViolationException e) {
            // A concurrent request registered the same email after the check above
            throw emailAlreadyRegistered();
        }
        log.info("Registered new user: {}", user.getEmail());

        return generateTokenResponse(user);
    }

    @Override
    @Transactional
    public TokenResponse login(LoginRequest request) {
        try {
            authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(request.getEmail(), request.getPassword()));
        } catch (DisabledException e) {
            throw new ApiException(ResponseStatus.ACCOUNT_DISABLED);
        } catch (BadCredentialsException e) {
            throw new ApiException(ResponseStatus.USERNAME_PASSWORD_INVALID);
        }

        User user = findUser(request.getEmail());

        user.setLastLoginAt(Instant.now());
        userRepository.save(user);

        log.info("User logged in: {}", user.getEmail());
        return generateTokenResponse(user);
    }

    @Override
    @Transactional
    public TokenResponse refreshToken(String refreshToken) {
        RefreshToken refreshTokenEntity = refreshTokenRepository.findByTokenForUpdate(refreshToken)
                .orElseThrow(() -> new ApiException(
                    ResponseStatus.INVALID_REFRESH_TOKEN, "Invalid refresh token"));

        if (!refreshTokenEntity.isValid()) {
            throw new ApiException(
                ResponseStatus.TOKEN_EXPIRED, "Refresh token expired or revoked");
        }

        User user = refreshTokenEntity.getUser();
        if (!user.getIsActive()) {
            throw new ApiException(
                ResponseStatus.ACCOUNT_DISABLED, "Account is disabled");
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

    @Override
    @Transactional(readOnly = true)
    public UserResponse getUser(String email) {
        User user = findUser(email);
        return UserResponse.builder()
                .id(user.getId())
                .email(user.getEmail())
                .firstName(user.getFirstName())
                .lastName(user.getLastName())
                .roles(user.getRoles().stream().map(Role::getName).sorted().toList())
                .build();
    }

    private User findUser(String email) {
        return userRepository.findByEmailWithRoles(email)
                .orElseThrow(() -> new ResourceNotFoundException(ResponseStatus.USER_NOT_FOUND));
    }

    private ResourceAlreadyExistsException emailAlreadyRegistered() {
        return new ResourceAlreadyExistsException(ResponseStatus.EMAIL_ALREADY_EXISTS, "Email already registered");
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