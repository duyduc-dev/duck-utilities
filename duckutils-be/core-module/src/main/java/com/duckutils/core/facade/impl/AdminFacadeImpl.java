package com.duckutils.core.facade.impl;

import com.duckutils.agent.dto.ConversationResponse;
import com.duckutils.agent.dto.ConversationSummaryResponse;
import com.duckutils.agent.services.ConversationEventService;
import com.duckutils.agent.services.ConversationService;
import com.duckutils.agent.services.UserActivityService;
import com.duckutils.common.dto.response.PageResponseDto;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.core.dto.admin.AdminActor;
import com.duckutils.core.dto.admin.AdminUserDetailResponse;
import com.duckutils.core.dto.admin.AdminUserResponse;
import com.duckutils.core.dto.admin.AuditLogFilter;
import com.duckutils.core.dto.admin.AuditLogResponse;
import com.duckutils.core.dto.admin.ImpersonationResponse;
import com.duckutils.core.dto.admin.UserFilter;
import com.duckutils.core.facade.AdminFacade;
import com.duckutils.core.service.AuditService;
import com.duckutils.core.service.JwtService;
import com.duckutils.usermanagement.entities.AuditLog;
import com.duckutils.usermanagement.entities.Role;
import com.duckutils.usermanagement.entities.User;
import com.duckutils.usermanagement.repositories.AuditLogRepository;
import com.duckutils.usermanagement.repositories.RoleRepository;
import com.duckutils.usermanagement.repositories.UserRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class AdminFacadeImpl implements AdminFacade {

    private static final String ADMIN_ROLE = "ROLE_ADMIN";

    private final UserRepository users;
    private final RoleRepository roles;
    private final AuditLogRepository auditLogs;
    private final AuditService audit;
    private final JwtService jwtService;
    private final ConversationService conversations;
    private final UserActivityService activity;
    private final ObjectMapper json;
    private final ConversationEventService events;

    @Override
    @Transactional(readOnly = true)
    public PageResponseDto<AdminUserResponse> listUsers(UserFilter filter, Pageable pageable) {
        Specification<User> spec = (root, query, cb) -> {
            List<Predicate> conditions = new ArrayList<>();

            // the email or the name contains the text
            if (filter.query() != null && !filter.query().isBlank()) {
                String pattern = "%" + escapeLike(filter.query().trim().toLowerCase()) + "%";
                conditions.add(cb.or(
                        cb.like(cb.lower(root.get("email")), pattern, '\\'),
                        cb.like(cb.lower(cb.concat(cb.concat(
                                cb.coalesce(root.<String>get("firstName"), ""), " "),
                                cb.coalesce(root.<String>get("lastName"), ""))), pattern, '\\')));
            }
            if (filter.active() != null) {
                conditions.add(cb.equal(root.get("isActive"), filter.active()));
            }
            if (filter.role() != null && !filter.role().isBlank()) {
                conditions.add(cb.equal(root.join("roles").get("name"), filter.role()));
            }
            return cb.and(conditions.toArray(new Predicate[0]));
        };
        Page<User> found = users.findAll(spec, pageable);
        return PageResponseDto.from(found.map(this::toUserResponse));
    }

    @Override
    @Transactional(readOnly = true)
    public AdminUserDetailResponse getUser(UUID id) {
        User user = findUser(id);
        return new AdminUserDetailResponse(toUserResponse(user), activity.of(id));
    }

    @Override
    @Transactional
    public AdminUserResponse setActive(AdminActor actor, UUID id, boolean active) {
        if (actor.id().equals(id)) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, "You cannot change your own account here");
        }
        User user = findUser(id);
        boolean was = Boolean.TRUE.equals(user.getIsActive());
        if (was == active) {
            return toUserResponse(user);
        }

        user.setIsActive(active);
        users.save(user);
        audit.record(
                actor,
                active ? "USER_ACTIVATED" : "USER_DEACTIVATED",
                "user",
                id,
                Map.of("active", was),
                Map.of("active", active));
        return toUserResponse(user);
    }

    @Override
    @Transactional
    public AdminUserResponse setRoles(AdminActor actor, UUID id, Set<String> names) {
        if (actor.id().equals(id)) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, "You cannot change your own account here");
        }
        User user = findUser(id);

        Set<Role> wanted = new HashSet<>();
        for (String name : names) {
            wanted.add(roles.findByName(name).orElseThrow(() -> new ApiException(
                    ResponseStatus.ROLE_NOT_FOUND, "Role not found: " + name)));
        }
        List<String> before = user.getRoles().stream().map(Role::getName).sorted().toList();
        List<String> after = wanted.stream().map(Role::getName).sorted().toList();
        if (before.equals(after)) {
            return toUserResponse(user);
        }

        user.setRoles(wanted);
        users.save(user);
        audit.record(actor, "USER_ROLES_CHANGED", "user", id, Map.of("roles", before), Map.of("roles", after));
        return toUserResponse(user);
    }

    @Override
    @Transactional
    public List<ConversationSummaryResponse> listConversations(AdminActor actor, UUID userId) {
        findUser(userId);
        audit.record(actor, "ADMIN_LIST_CONVERSATIONS", "user", userId, null, null);
        return conversations.list(userId, null);
    }

    @Override
    @Transactional
    public ConversationResponse getConversation(AdminActor actor, UUID conversationId) {
        ConversationResponse conversation = conversations.getForAdmin(conversationId);
        audit.record(actor, "ADMIN_VIEW_CONVERSATION", "conversation", conversationId, null, null);
        return conversation;
    }

    @Override
    @Transactional
    public ImpersonationResponse impersonate(AdminActor actor, UUID userId) {
        if (actor.id().equals(userId)) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, "You are already signed in as this user");
        }
        User target = findUser(userId);
        if (!Boolean.TRUE.equals(target.getIsActive())) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, "This account is deactivated");
        }
        if (target.getRoles().stream().anyMatch(role -> ADMIN_ROLE.equals(role.getName()))) {
            throw new ApiException(ResponseStatus.FORBIDDEN, "You cannot sign in as another admin");
        }

        String token = jwtService.generateImpersonationToken(target, actor.id());
        audit.record(actor, "IMPERSONATION_START", "user", userId, null, Map.of("email", target.getEmail()));
        log.info("Admin {} signed in as {}", actor.id(), target.getEmail());
        return new ImpersonationResponse(token, jwtService.getImpersonationExpiration(), toUserResponse(target));
    }

    @Override
    @Transactional
    public void endImpersonation(String accessToken, String ipAddress, String userAgent) {
        UUID adminId = jwtService.extractImpersonator(accessToken);
        if (adminId == null) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, "This session is not an admin's");
        }
        UUID userId = jwtService.extractUserId(accessToken);
        audit.record(new AdminActor(adminId, ipAddress, userAgent), "IMPERSONATION_END", "user", userId, null, null);
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponseDto<AuditLogResponse> listAuditLogs(AuditLogFilter filter, Pageable pageable) {
        Specification<AuditLog> spec = (root, query, cb) -> {
            List<Predicate> conditions = new ArrayList<>();
            if (filter.action() != null && !filter.action().isBlank()) {
                conditions.add(cb.equal(root.get("action"), filter.action()));
            }
            if (filter.actorId() != null) {
                conditions.add(cb.equal(root.get("user").get("id"), filter.actorId()));
            }
            if (filter.entityType() != null && !filter.entityType().isBlank()) {
                conditions.add(cb.equal(root.get("entityType"), filter.entityType()));
            }
            if (filter.entityId() != null) {
                conditions.add(cb.equal(root.get("entityId"), filter.entityId()));
            }
            if (filter.from() != null) {
                conditions.add(cb.greaterThanOrEqualTo(root.get("createdAt"), filter.from()));
            }
            if (filter.to() != null) {
                conditions.add(cb.lessThan(root.get("createdAt"), filter.to()));
            }
            return cb.and(conditions.toArray(new Predicate[0]));
        };
        Page<AuditLog> found = auditLogs.findAll(spec, pageable);
        return PageResponseDto.from(found.map(this::toResponse));
    }

    private AdminUserResponse toUserResponse(User user) {
        return AdminUserResponse.from(user, events.isOnline(user.getId()));
    }

    private AuditLogResponse toResponse(AuditLog entry) {
        User actor = entry.getUser();
        return new AuditLogResponse(
                entry.getId(),
                actor == null ? null : actor.getId(),
                actor == null ? null : actor.getEmail(),
                entry.getAction(),
                entry.getEntityType(),
                entry.getEntityId(),
                parse(entry.getOldValues()),
                parse(entry.getNewValues()),
                entry.getIpAddress() == null ? null : entry.getIpAddress().getHostAddress(),
                entry.getUserAgent(),
                entry.getCreatedAt());
    }

    private JsonNode parse(String text) {
        if (text == null) {
            return null;
        }
        try {
            return json.readTree(text);
        } catch (JsonProcessingException e) {
            return null;
        }
    }

    private User findUser(UUID id) {
        return users.findByIdWithRoles(id)
                .orElseThrow(() -> new ApiException(ResponseStatus.USER_NOT_FOUND));
    }

    private static String escapeLike(String text) {
        return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
