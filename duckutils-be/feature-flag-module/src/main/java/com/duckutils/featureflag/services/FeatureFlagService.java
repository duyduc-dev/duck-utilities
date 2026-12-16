package com.duckutils.featureflag.services;

import com.duckutils.featureflag.entities.FeatureFlag;
import com.duckutils.featureflag.enums.FeatureFlagAudience;
import com.duckutils.featureflag.enums.FeatureFlagKey;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** A row in the database whose key is not a {@link FeatureFlagKey} is left out of every answer, and logged once. */
public interface FeatureFlagService {

    /**
     * Every flag key with its value for one user: off when the flag is disabled, then by its audience.
     * A null user is a user who is in no list. The flags and their lists are kept for 5 seconds, and dropped when a
     * flag is changed here.
     */
    Map<FeatureFlagKey, Boolean> enabledFlags(UUID userId);

    /** Every flag, read from the database (not from the 5 second copy), ordered by key. */
    List<FeatureFlag> list();

    /** Throws a 404 error when the database has no row for the key. */
    FeatureFlag get(FeatureFlagKey key);

    /**
     * Replaces the switch, the audience and the list of users. The list is stored empty for {@code ALL}. The users
     * must exist: that is checked by the caller. Throws a 404 error when the database has no row for the key.
     */
    FeatureFlag update(
            FeatureFlagKey key,
            boolean enabled,
            FeatureFlagAudience audience,
            Set<UUID> userIds,
            UUID adminId
    );
}
