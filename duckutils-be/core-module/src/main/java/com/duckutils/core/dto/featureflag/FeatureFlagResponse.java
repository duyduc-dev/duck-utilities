package com.duckutils.core.dto.featureflag;

import com.duckutils.featureflag.enums.FeatureFlagKey;

import java.time.Instant;

/** A flag for the admin page. {@code updatedBy} is the email of the admin, or null for a change made in the database. */
public record FeatureFlagResponse(
        FeatureFlagKey key,
        boolean enabled,
        String description,
        Instant updatedAt,
        String updatedBy
) {
}
