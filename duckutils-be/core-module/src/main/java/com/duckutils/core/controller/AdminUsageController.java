package com.duckutils.core.controller;

import com.duckutils.agent.dto.GrantResetsRequest;
import com.duckutils.agent.dto.TokenLimits;
import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.core.dto.admin.AdminActor;
import com.duckutils.core.dto.admin.AdminUsagePage;
import com.duckutils.core.facade.AdminUsageFacade;
import com.duckutils.core.service.AuthenticatedUser;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** Only for ROLE_ADMIN (see SecurityConfig), which a token of an admin signed in as a user does not have. */
@RestController
@RequestMapping("/api/v1/admin/usage")
@RequiredArgsConstructor
@Tag(name = "Admin usage", description = "Token limits and resets")
public class AdminUsageController {

    private static final int MAX_PAGE_SIZE = 100;

    private final AdminUsageFacade usageFacade;

    @GetMapping("/settings")
    public ResponseDto<TokenLimits> settings() {
        return ResponseDto.success(usageFacade.defaults());
    }

    @PutMapping("/settings")
    public ResponseDto<TokenLimits> saveSettings(
            @AuthenticationPrincipal AuthenticatedUser admin,
            HttpServletRequest http,
            @Valid @RequestBody TokenLimits limits) {
        return ResponseDto.success(usageFacade.saveDefaults(actorOf(admin, http), limits));
    }

    @GetMapping("/users")
    public ResponseDto<AdminUsagePage> users(
            @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        PageRequest pageable = PageRequest.of(
                Math.max(page, 0),
                Math.min(Math.max(size, 1), MAX_PAGE_SIZE),
                Sort.by(Sort.Direction.DESC, "createdAt"));
        return ResponseDto.success(usageFacade.users(search, pageable));
    }

    @PutMapping("/users/{userId}/limits")
    public ResponseDto<Void> setLimits(
            @AuthenticationPrincipal AuthenticatedUser admin,
            HttpServletRequest http,
            @PathVariable UUID userId,
            @Valid @RequestBody TokenLimits limits) {
        usageFacade.setOverride(actorOf(admin, http), userId, limits);
        return ResponseDto.success(null);
    }

    @DeleteMapping("/users/{userId}/limits")
    public ResponseDto<Void> removeLimits(
            @AuthenticationPrincipal AuthenticatedUser admin, HttpServletRequest http, @PathVariable UUID userId) {
        usageFacade.removeOverride(actorOf(admin, http), userId);
        return ResponseDto.success(null);
    }

    @PostMapping("/users/{userId}/resets")
    public ResponseDto<Void> grantResets(
            @AuthenticationPrincipal AuthenticatedUser admin,
            HttpServletRequest http,
            @PathVariable UUID userId,
            @Valid @RequestBody GrantResetsRequest request) {
        usageFacade.grantResets(actorOf(admin, http), userId, request);
        return ResponseDto.success(null);
    }

    @DeleteMapping("/resets/{id}")
    public ResponseDto<Void> deleteReset(
            @AuthenticationPrincipal AuthenticatedUser admin, HttpServletRequest http, @PathVariable UUID id) {
        usageFacade.deleteReset(actorOf(admin, http), id);
        return ResponseDto.success(null);
    }

    private static AdminActor actorOf(AuthenticatedUser admin, HttpServletRequest http) {
        return new AdminActor(admin.getId(), http.getRemoteAddr(), http.getHeader("User-Agent"));
    }
}
