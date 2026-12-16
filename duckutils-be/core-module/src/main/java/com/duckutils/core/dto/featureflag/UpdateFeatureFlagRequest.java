package com.duckutils.core.dto.featureflag;

import jakarta.validation.constraints.NotNull;

public record UpdateFeatureFlagRequest(@NotNull Boolean enabled) {
}
