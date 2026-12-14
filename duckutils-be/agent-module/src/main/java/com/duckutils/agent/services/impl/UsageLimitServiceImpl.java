package com.duckutils.agent.services.impl;

import com.duckutils.agent.dto.GrantResetsRequest;
import com.duckutils.agent.dto.TokenLimits;
import com.duckutils.agent.dto.UsageLimitsResponse;
import com.duckutils.agent.dto.UsageResetResponse;
import com.duckutils.agent.dto.UserUsage;
import com.duckutils.agent.entities.UsageReset;
import com.duckutils.agent.entities.UsageSettings;
import com.duckutils.agent.entities.UsageUserLimit;
import com.duckutils.agent.entities.UsageWindow;
import com.duckutils.agent.entities.UsageWindowId;
import com.duckutils.agent.enums.UsageResetScope;
import com.duckutils.agent.enums.UsageScope;
import com.duckutils.agent.repositories.UsageResetRepository;
import com.duckutils.agent.repositories.UsageSettingsRepository;
import com.duckutils.agent.repositories.UsageUserLimitRepository;
import com.duckutils.agent.repositories.UsageWindowRepository;
import com.duckutils.agent.services.UsageLimitService;
import com.duckutils.common.exceptions.ResourceNotFoundException;
import com.duckutils.common.exceptions.UsageLimitReachedException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class UsageLimitServiceImpl implements UsageLimitService {

    private final UsageSettingsRepository settings;
    private final UsageUserLimitRepository overrides;
    private final UsageWindowRepository windows;
    private final UsageResetRepository resets;

    @Override
    @Transactional(readOnly = true)
    public void requireAllowed(UUID userId) {
        UsageLimitsResponse limits = limits(userId);
        boolean sessionFull = isFull(limits.session());
        boolean weekFull = isFull(limits.week());
        if (!sessionFull && !weekFull) {
            return;
        }

        // with both used up, the one that ends later says when the user can go on
        boolean weekBlocks = weekFull
                && (!sessionFull
                || limits.week().resetsAt() == null
                || limits.session().resetsAt() != null
                && limits.week().resetsAt().isAfter(limits.session().resetsAt()));
        throw weekBlocks
                ? new UsageLimitReachedException(UsageScope.WEEK.value(), limits.week().resetsAt())
                : new UsageLimitReachedException(UsageScope.SESSION.value(), limits.session().resetsAt());
    }

    private static boolean isFull(UsageLimitsResponse.Window window) {
        return window.limit() != null && window.used() >= window.limit();
    }

    @Override
    @Transactional
    public void record(UUID userId, long tokens) {
        if (tokens <= 0) {
            return;
        }
        Instant now = Instant.now();
        for (UsageScope scope : UsageScope.values()) {
            windows.add(userId, scope.name(), tokens, now, now.minus(scope.length()));
        }
    }

    @Override
    @Transactional(readOnly = true)
    public UsageLimitsResponse limits(UUID userId) {
        UserUsageData data = load(List.of(userId));
        TokenLimits limits = data.limitsOf(userId);
        return new UsageLimitsResponse(
                data.window(userId, UsageScope.SESSION, limits.sessionTokenLimit()),
                data.window(userId, UsageScope.WEEK, limits.weeklyTokenLimit()),
                data.resetsOf(userId));
    }

    @Override
    @Transactional
    public UsageLimitsResponse useReset(UUID userId, UUID resetId) {
        if (resets.use(resetId, userId, Instant.now()) == 0) {
            throw new ResourceNotFoundException("Reset not found");
        }
        UsageResetScope scope = resets.findById(resetId).orElseThrow().getScope();
        for (UsageScope window : scope.windows()) {
            windows.deleteById(new UsageWindowId(userId, window));
        }
        return limits(userId);
    }

    @Override
    @Transactional(readOnly = true)
    public TokenLimits defaults() {
        UsageSettings row = settings.findById(UsageSettings.ID).orElseThrow();
        return new TokenLimits(row.getSessionTokenLimit(), row.getWeeklyTokenLimit());
    }

    @Override
    @Transactional
    public TokenLimits saveDefaults(TokenLimits limits) {
        UsageSettings row = settings.findById(UsageSettings.ID).orElseThrow();
        row.setSessionTokenLimit(limits.sessionTokenLimit());
        row.setWeeklyTokenLimit(limits.weeklyTokenLimit());
        return limits;
    }

    @Override
    @Transactional(readOnly = true)
    public Map<UUID, UserUsage> ofUsers(Collection<UUID> userIds) {
        UserUsageData data = load(userIds);
        return userIds.stream().collect(Collectors.toMap(Function.identity(), userId -> {
            TokenLimits limits = data.limitsOf(userId);
            return new UserUsage(
                    data.window(userId, UsageScope.SESSION, limits.sessionTokenLimit()).used(),
                    data.window(userId, UsageScope.WEEK, limits.weeklyTokenLimit()).used(),
                    limits.sessionTokenLimit(),
                    limits.weeklyTokenLimit(),
                    data.overrides().containsKey(userId),
                    data.resetsOf(userId));
        }));
    }

    @Override
    @Transactional
    public void setOverride(UUID userId, TokenLimits limits) {
        UsageUserLimit row = new UsageUserLimit();
        row.setUserId(userId);
        row.setSessionTokenLimit(limits.sessionTokenLimit());
        row.setWeeklyTokenLimit(limits.weeklyTokenLimit());
        overrides.save(row);
    }

    @Override
    @Transactional
    public void removeOverride(UUID userId) {
        overrides.deleteById(userId);
    }

    @Override
    @Transactional
    public void grantResets(UUID userId, GrantResetsRequest request) {
        List<UsageReset> granted = new ArrayList<>();
        for (int i = 0; i < request.count(); i++) {
            UsageReset reset = new UsageReset();
            reset.setId(UUID.randomUUID());
            reset.setUserId(userId);
            reset.setScope(request.scope());
            reset.setExpiresAt(request.expiresAt());
            granted.add(reset);
        }
        resets.saveAll(granted);
    }

    @Override
    @Transactional
    public void deleteReset(UUID resetId) {
        UsageReset reset = resets.findById(resetId)
                .orElseThrow(() -> new ResourceNotFoundException("Reset not found"));
        resets.delete(reset);
    }

    /** Everything about these users, read in one query for each table. */
    private UserUsageData load(Collection<UUID> userIds) {
        Instant now = Instant.now();
        return new UserUsageData(
                now,
                defaults(),
                overrides.findAllById(userIds).stream()
                        .collect(Collectors.toMap(UsageUserLimit::getUserId, Function.identity())),
                windows.findByIdUserIdIn(userIds).stream()
                        .collect(Collectors.toMap(UsageWindow::getId, Function.identity())),
                resets.findByUserIdInAndUsedAtIsNullAndExpiresAtAfterOrderByExpiresAtAsc(userIds, now).stream()
                        .collect(Collectors.groupingBy(UsageReset::getUserId)));
    }

    private record UserUsageData(
            Instant now,
            TokenLimits defaults,
            Map<UUID, UsageUserLimit> overrides,
            Map<UsageWindowId, UsageWindow> windows,
            Map<UUID, List<UsageReset>> resets
    ) {

        TokenLimits limitsOf(UUID userId) {
            UsageUserLimit own = overrides.get(userId);
            return own == null ? defaults : new TokenLimits(own.getSessionTokenLimit(), own.getWeeklyTokenLimit());
        }

        UsageLimitsResponse.Window window(UUID userId, UsageScope scope, Long limit) {
            UsageWindow window = windows.get(new UsageWindowId(userId, scope));
            boolean isActive = window != null && window.getStartedAt().plus(scope.length()).isAfter(now);
            return new UsageLimitsResponse.Window(
                    limit,
                    isActive ? window.getUsed() : 0,
                    isActive ? window.getStartedAt() : null,
                    isActive ? window.getStartedAt().plus(scope.length()) : null,
                    scope.length().toSeconds());
        }

        List<UsageResetResponse> resetsOf(UUID userId) {
            return resets.getOrDefault(userId, List.of()).stream()
                    .map(reset -> new UsageResetResponse(reset.getId(), reset.getScope(), reset.getExpiresAt()))
                    .toList();
        }
    }
}
