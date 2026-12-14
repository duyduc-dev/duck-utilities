package com.duckutils.core.controller;

import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.core.dto.auth.GoogleLoginRequest;
import com.duckutils.core.dto.auth.LoginRequest;
import com.duckutils.core.dto.auth.RegisterRequest;
import com.duckutils.core.dto.auth.TokenResponse;
import com.duckutils.core.dto.auth.UserResponse;
import com.duckutils.core.dto.auth.UpdateProfileRequest;
import com.duckutils.core.service.AuthenticatedUser;
import com.duckutils.core.facade.AdminFacade;
import com.duckutils.core.facade.AuthFacade;
import com.duckutils.core.facade.AvatarFacade;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.ToString;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
@Tag(name = "Authentication", description = "Authentication endpoints")
public class AuthController {

    private final AuthFacade authFacade;
    private final AdminFacade adminFacade;
    private final AvatarFacade avatarFacade;

    @PostMapping("/register")
    @Operation(summary = "Register a new user")
    public ResponseEntity<ResponseDto<TokenResponse>> register(@Valid @RequestBody RegisterRequest request) {
        TokenResponse response = authFacade.register(request);
        return ResponseEntity.ok(new ResponseDto<>(ResponseStatus.OK, response, "User registered successfully"));
    }

    @PostMapping("/login")
    @Operation(summary = "Login with email and password")
    public ResponseEntity<ResponseDto<TokenResponse>> login(@Valid @RequestBody LoginRequest request) {
        TokenResponse response = authFacade.login(request);
        return ResponseEntity.ok(new ResponseDto<>(ResponseStatus.OK, response, "Login successful"));
    }

    @PostMapping("/google")
    @Operation(summary = "Login with a Google ID token")
    public ResponseEntity<ResponseDto<TokenResponse>> loginWithGoogle(@Valid @RequestBody GoogleLoginRequest request) {
        TokenResponse response = authFacade.loginWithGoogle(request);
        return ResponseEntity.ok(new ResponseDto<>(ResponseStatus.OK, response, "Login successful"));
    }

    @PostMapping("/refresh")
    @Operation(summary = "Refresh access token using refresh token")
    public ResponseEntity<ResponseDto<TokenResponse>> refreshToken(@Valid @RequestBody RefreshTokenRequest request) {
        TokenResponse response = authFacade.refreshToken(request.getRefreshToken());
        return ResponseEntity.ok(new ResponseDto<>(ResponseStatus.OK, response, "Token refreshed successfully"));
    }

    @PostMapping("/logout")
    @Operation(summary = "Logout current session")
    public ResponseEntity<ResponseDto<Void>> logout(@Valid @RequestBody RefreshTokenRequest request) {
        authFacade.logout(request.getRefreshToken());
        return ResponseEntity.ok(new ResponseDto<>(ResponseStatus.OK, "Logged out successfully"));
    }

    @GetMapping("/me")
    @Operation(summary = "Get the signed-in user")
    public ResponseEntity<ResponseDto<UserResponse>> me(@AuthenticationPrincipal UserDetails principal) {
        UserResponse response = authFacade.getUser(principal.getUsername());
        return ResponseEntity.ok(ResponseDto.success(response));
    }

    @PatchMapping("/me")
    @Operation(summary = "Change the name of the signed-in user")
    public ResponseEntity<ResponseDto<UserResponse>> updateMe(
            @AuthenticationPrincipal UserDetails principal, @RequestBody UpdateProfileRequest request) {
        return ResponseEntity.ok(ResponseDto.success(authFacade.updateProfile(principal.getUsername(), request)));
    }

    @PostMapping(value = "/me/avatar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Upload the picture of the signed-in user")
    public ResponseEntity<ResponseDto<UserResponse>> uploadAvatar(
            @AuthenticationPrincipal UserDetails principal,
            @RequestHeader("Authorization") String authorization,
            @RequestPart("file") MultipartFile file) throws IOException {
        UserResponse response = avatarFacade.upload(
                principal.getUsername(),
                authorization.replaceFirst("^Bearer ", ""),
                file);
        return ResponseEntity.ok(ResponseDto.success(response));
    }

    @DeleteMapping("/me/avatar")
    @Operation(summary = "Remove the picture of the signed-in user")
    public ResponseEntity<ResponseDto<UserResponse>> removeAvatar(
            @AuthenticationPrincipal UserDetails principal,
            @RequestHeader("Authorization") String authorization) {
        UserResponse response = avatarFacade.remove(
                principal.getUsername(),
                authorization.replaceFirst("^Bearer ", ""));
        return ResponseEntity.ok(ResponseDto.success(response));
    }

    /** Sessions live in refresh tokens only; no cookie is used, so there is none to clear. */
    @PostMapping("/logout-all")
    @Operation(summary = "End every session of the signed-in user")
    public ResponseEntity<ResponseDto<Void>> logoutAll(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader("Authorization") String authorization) {
        authFacade.logoutAll(user.getId(), authorization.replaceFirst("^Bearer ", ""));
        return ResponseEntity.ok(new ResponseDto<>(ResponseStatus.OK, "Logged out everywhere"));
    }

    /** An admin leaves the user they signed in as; the call carries that user's access token. */
    @PostMapping("/impersonation/end")
    @Operation(summary = "End an admin's session as another user")
    public ResponseEntity<ResponseDto<Void>> endImpersonation(
            @RequestHeader("Authorization") String authorization, HttpServletRequest http) {
        adminFacade.endImpersonation(
                authorization.replaceFirst("^Bearer ", ""), http.getRemoteAddr(), http.getHeader("User-Agent"));
        return ResponseEntity.ok(new ResponseDto<>(ResponseStatus.OK, "Session ended"));
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RefreshTokenRequest {
        @ToString.Exclude
        @NotBlank
        private String refreshToken;
    }
}