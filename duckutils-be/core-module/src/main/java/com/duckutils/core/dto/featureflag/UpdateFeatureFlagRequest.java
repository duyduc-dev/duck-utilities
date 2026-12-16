package com.duckutils.core.dto.featureflag;

import com.duckutils.featureflag.enums.FeatureFlagAudience;
import jakarta.validation.constraints.NotNull;

import java.util.List;
import java.util.UUID;

/** A full replace. {@code userIds} is optional, and ignored (stored empty) for {@code ALL}. */
public record UpdateFeatureFlagRequest(
        @NotNull Boolean enabled,
        @NotNull FeatureFlagAudience audience,
        List<UUID> userIds
) {
}
