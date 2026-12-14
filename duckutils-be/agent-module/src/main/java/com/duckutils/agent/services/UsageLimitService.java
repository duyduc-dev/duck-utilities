package com.duckutils.agent.services;

import com.duckutils.agent.dto.GrantResetsRequest;
import com.duckutils.agent.dto.TokenLimits;
import com.duckutils.agent.dto.UsageLimitsResponse;
import com.duckutils.agent.dto.UserUsage;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;

/**
 * The model tokens users may use: per window of 5 hours and of 7 days, each starting with the first use after the
 * last one ended.
 */
public interface UsageLimitService {

    /**
     * To be asked before a new model run.
     *
     * @throws com.duckutils.common.exceptions.UsageLimitReachedException when a window is used up
     */
    void requireAllowed(UUID userId);

    /** Counts the tokens of one request against both windows. Nothing happens for 0. */
    void record(UUID userId, long tokens);

    UsageLimitsResponse limits(UUID userId);

    /**
     * Clears the window the reset is for, and uses the reset up.
     *
     * @throws com.duckutils.common.exceptions.ResourceNotFoundException when the user has no such usable reset
     */
    UsageLimitsResponse useReset(UUID userId, UUID resetId);

    TokenLimits defaults();

    TokenLimits saveDefaults(TokenLimits limits);

    /** By user id, one for each id given. */
    Map<UUID, UserUsage> ofUsers(Collection<UUID> userIds);

    /** Gives the user limits of their own. */
    void setOverride(UUID userId, TokenLimits limits);

    /** Puts the user back on the default limits. */
    void removeOverride(UUID userId);

    void grantResets(UUID userId, GrantResetsRequest request);

    /** @throws com.duckutils.common.exceptions.ResourceNotFoundException when there is no such reset */
    void deleteReset(UUID resetId);
}
