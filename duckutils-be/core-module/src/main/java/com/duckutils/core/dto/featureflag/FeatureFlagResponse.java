package com.duckutils.core.dto.featureflag;

import com.duckutils.featureflag.enums.FeatureFlagAudience;
import com.duckutils.featureflag.enums.FeatureFlagKey;

import java.time.Instant;
import java.util.List;

/**
 * A flag for the admin page. {@code updatedBy} is the email of the admin, or null for a change made in the
 * database. {@code users} is the list of the audience, empty for {@code ALL}.
 */
public record FeatureFlagResponse(
        FeatureFlagKey key,
        boolean enabled,
        String description,
        Instant updatedAt,
        String updatedBy,
        FeatureFlagAudience audience,
        List<FeatureFlagUserResponse> users
) {
}
