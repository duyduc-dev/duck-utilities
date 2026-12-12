package com.duckutils.core.controller;

import com.duckutils.agent.dto.ConversationResponse;
import com.duckutils.agent.dto.ConversationSummaryResponse;
import com.duckutils.common.dto.response.PageResponseDto;
import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.core.dto.admin.AdminActor;
import com.duckutils.core.dto.admin.AdminUserDetailResponse;
import com.duckutils.core.dto.admin.AdminUserResponse;
import com.duckutils.core.dto.admin.AuditLogFilter;
import com.duckutils.core.dto.admin.AuditLogResponse;
import com.duckutils.core.dto.admin.ImpersonationResponse;
import com.duckutils.core.dto.admin.UpdateActiveRequest;
import com.duckutils.core.dto.admin.UpdateRolesRequest;
import com.duckutils.core.dto.admin.UserFilter;
import com.duckutils.core.facade.AdminFacade;
import com.duckutils.core.service.AuthenticatedUser;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Only for ROLE_ADMIN (see SecurityConfig). */
@RestController
@RequestMapping("/api/v1/admin")
@RequiredArgsConstructor
@Tag(name = "Admin", description = "Users, the audit log and signing in as a user")
public class AdminController {

    private static final int MAX_PAGE_SIZE = 100;

    private final AdminFacade adminFacade;

    @GetMapping("/users")
    public ResponseDto<PageResponseDto<AdminUserResponse>> users(
            @RequestParam(required = false) String query,
            @RequestParam(required = false) Boolean active,
            @RequestParam(required = false) String role,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        PageRequest pageable = pageOf(page, size, Sort.by(Sort.Direction.DESC, "createdAt"));
        return ResponseDto.success(adminFacade.listUsers(new UserFilter(query, active, role), pageable));
    }

    @GetMapping("/users/{id}")
    public ResponseDto<AdminUserDetailResponse> user(@PathVariable UUID id) {
        return ResponseDto.success(adminFacade.getUser(id));
    }

    @PatchMapping("/users/{id}/active")
    public ResponseDto<AdminUserResponse> setActive(
            @AuthenticationPrincipal AuthenticatedUser admin,
            HttpServletRequest http,
            @PathVariable UUID id,
            @Valid @RequestBody UpdateActiveRequest request) {
        return ResponseDto.success(adminFacade.setActive(actorOf(admin, http), id, request.active()));
    }

    @PutMapping("/users/{id}/roles")
    public ResponseDto<AdminUserResponse> setRoles(
            @AuthenticationPrincipal AuthenticatedUser admin,
            HttpServletRequest http,
            @PathVariable UUID id,
            @Valid @RequestBody UpdateRolesRequest request) {
        return ResponseDto.success(adminFacade.setRoles(actorOf(admin, http), id, request.roles()));
    }

    @GetMapping("/users/{id}/conversations")
    public ResponseDto<List<ConversationSummaryResponse>> conversations(
            @AuthenticationPrincipal AuthenticatedUser admin, HttpServletRequest http, @PathVariable UUID id) {
        return ResponseDto.success(adminFacade.listConversations(actorOf(admin, http), id));
    }

    @GetMapping("/conversations/{id}")
    public ResponseDto<ConversationResponse> conversation(
            @AuthenticationPrincipal AuthenticatedUser admin, HttpServletRequest http, @PathVariable UUID id) {
        return ResponseDto.success(adminFacade.getConversation(actorOf(admin, http), id));
    }

    @PostMapping("/users/{id}/impersonate")
    public ResponseDto<ImpersonationResponse> impersonate(
            @AuthenticationPrincipal AuthenticatedUser admin, HttpServletRequest http, @PathVariable UUID id) {
        return ResponseDto.success(adminFacade.impersonate(actorOf(admin, http), id));
    }

    @GetMapping("/audit-logs")
    public ResponseDto<PageResponseDto<AuditLogResponse>> auditLogs(
            @RequestParam(required = false) String action,
            @RequestParam(required = false) UUID actorId,
            @RequestParam(required = false) String entityType,
            @RequestParam(required = false) UUID entityId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        AuditLogFilter filter = new AuditLogFilter(action, actorId, entityType, entityId, from, to);
        PageRequest pageable = pageOf(page, size, Sort.by(Sort.Direction.DESC, "createdAt"));
        return ResponseDto.success(adminFacade.listAuditLogs(filter, pageable));
    }

    private static PageRequest pageOf(int page, int size, Sort sort) {
        return PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), MAX_PAGE_SIZE), sort);
    }

    private static AdminActor actorOf(AuthenticatedUser admin, HttpServletRequest http) {
        return new AdminActor(admin.getId(), http.getRemoteAddr(), http.getHeader("User-Agent"));
    }
}
