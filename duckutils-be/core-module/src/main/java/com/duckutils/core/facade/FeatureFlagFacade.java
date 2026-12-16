package com.duckutils.core.facade;

import com.duckutils.core.dto.admin.AdminActor;
import com.duckutils.core.dto.featureflag.FeatureFlagResponse;
import com.duckutils.core.dto.featureflag.FeatureFlagsResponse;
import com.duckutils.featureflag.enums.FeatureFlagAudience;
import com.duckutils.featureflag.enums.FeatureFlagKey;

import java.util.List;
import java.util.Set;
import java.util.UUID;

public interface FeatureFlagFacade {

    /** Every flag key with its value for one user; a null user is a user who is in no list. */
    FeatureFlagsResponse getFlags(UUID userId);

    List<FeatureFlagResponse> list();

    /**
     * A full replace, written to the audit log. Throws a 400 error for a user id that is not a user, and a 404 error
     * when the database has no row for the key.
     */
    FeatureFlagResponse update(
            AdminActor actor,
            FeatureFlagKey key,
            boolean enabled,
            FeatureFlagAudience audience,
            Set<UUID> userIds
    );
}
