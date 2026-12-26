package com.duckutils.core.dto.featureflag;

import com.duckutils.featureflag.enums.FeatureFlagKey;

import java.util.Map;

/** Every flag key with its value: {"flags": {"claude_agent": false}}. */
public record FeatureFlagsResponse(Map<FeatureFlagKey, Boolean> flags) {
}
