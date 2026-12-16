package com.duckutils.core.dto.featureflag;

import com.duckutils.featureflag.enums.FeatureFlagKey;

import java.util.Map;

/** Every flag key with its value: {"flags": {"herdr_chat": false}}. */
public record FeatureFlagsResponse(Map<FeatureFlagKey, Boolean> flags) {
}
