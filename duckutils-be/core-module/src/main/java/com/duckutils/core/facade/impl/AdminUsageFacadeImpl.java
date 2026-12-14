package com.duckutils.core.facade.impl;

import com.duckutils.agent.dto.GrantResetsRequest;
import com.duckutils.agent.dto.TokenLimits;
import com.duckutils.agent.dto.UserUsage;
import com.duckutils.agent.services.UsageLimitService;
import com.duckutils.common.dto.response.PageResponseDto;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.duckutils.core.dto.admin.AdminActor;
import com.duckutils.core.dto.admin.AdminUsagePage;
import com.duckutils.core.dto.admin.AdminUsageUser;
import com.duckutils.core.dto.admin.AdminUserResponse;
import com.duckutils.core.dto.admin.UserFilter;
import com.duckutils.core.facade.AdminFacade;
import com.duckutils.core.facade.AdminUsageFacade;
import com.duckutils.core.service.AuditService;
import com.duckutils.usermanagement.repositories.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Service
@RequiredArgsConstructor
public class AdminUsageFacadeImpl implements AdminUsageFacade {

    private final UsageLimitService usageLimits;
    private final AdminFacade adminFacade;
    private final UserRepository users;
    private final AuditService audit;

    @Override
    public TokenLimits defaults() {
        return usageLimits.defaults();
    }

    @Override
    @Transactional
    public TokenLimits saveDefaults(AdminActor actor, TokenLimits limits) {
        TokenLimits before = usageLimits.defaults();
        TokenLimits saved = usageLimits.saveDefaults(limits);
        audit.record(actor, "USAGE_DEFAULTS_CHANGED", "usage", null, values(before), values(saved));
        return saved;
    }

    @Override
    @Transactional(readOnly = true)
    public AdminUsagePage users(String search, Pageable pageable) {
        // the same search as the list of users
        PageResponseDto<AdminUserResponse> found =
                adminFacade.listUsers(new UserFilter(search, null, null), pageable);
        Map<UUID, UserUsage> usage = usageLimits.ofUsers(
                found.getContent().stream().map(AdminUserResponse::id).toList());

        List<AdminUsageUser> items = found.getContent().stream()
                .map(user -> {
                    UserUsage used = usage.get(user.id());
                    String name = Stream.of(user.firstName(), user.lastName())
                            .filter(part -> part != null && !part.isBlank())
                            .collect(Collectors.joining(" "));
                    return new AdminUsageUser(
                            user.id(),
                            user.email(),
                            name.isEmpty() ? user.email() : name,
                            used.sessionUsed(),
                            used.weekUsed(),
                            used.sessionLimit(),
                            used.weekLimit(),
                            used.hasOverride(),
                            used.resets());
                })
                .toList();
        return new AdminUsagePage(items, found.getTotalItems());
    }

    @Override
    @Transactional
    public void setOverride(AdminActor actor, UUID userId, TokenLimits limits) {
        requireUser(userId);
        usageLimits.setOverride(userId, limits);
        audit.record(actor, "USAGE_LIMITS_SET", "user", userId, null, values(limits));
    }

    @Override
    @Transactional
    public void removeOverride(AdminActor actor, UUID userId) {
        requireUser(userId);
        usageLimits.removeOverride(userId);
        audit.record(actor, "USAGE_LIMITS_REMOVED", "user", userId, null, null);
    }

    @Override
    @Transactional
    public void grantResets(AdminActor actor, UUID userId, GrantResetsRequest request) {
        requireUser(userId);
        usageLimits.grantResets(userId, request);
        audit.record(actor, "USAGE_RESETS_GRANTED", "user", userId, null, Map.of(
                "scope", request.scope().value(),
                "expiresAt", request.expiresAt().toString(),
                "count", request.count()));
    }

    @Override
    @Transactional
    public void deleteReset(AdminActor actor, UUID resetId) {
        usageLimits.deleteReset(resetId);
        audit.record(actor, "USAGE_RESET_DELETED", "usage_reset", resetId, null, null);
    }

    private void requireUser(UUID userId) {
        if (!users.existsById(userId)) {
            throw new ResourceNotFoundException(ResponseStatus.USER_NOT_FOUND);
        }
    }

    /** For the audit log; a null limit (unlimited) is kept. */
    private static Map<String, Object> values(TokenLimits limits) {
        Map<String, Object> values = new HashMap<>();
        values.put("sessionTokenLimit", limits.sessionTokenLimit());
        values.put("weeklyTokenLimit", limits.weeklyTokenLimit());
        return values;
    }
}
