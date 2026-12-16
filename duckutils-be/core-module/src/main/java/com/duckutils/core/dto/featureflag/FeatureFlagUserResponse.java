package com.duckutils.core.dto.featureflag;

import java.util.UUID;

/** A user of the list of a flag. {@code name} is the first and last name, empty when the user has none. */
public record FeatureFlagUserResponse(
        UUID id,
        String email,
        String name
) {
}
