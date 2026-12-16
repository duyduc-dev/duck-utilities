package com.duckutils.featureflag.services;

import com.duckutils.featureflag.entities.FeatureFlag;
import com.duckutils.featureflag.enums.FeatureFlagKey;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** A row in the database whose key is not a {@link FeatureFlagKey} is left out of every answer, and logged once. */
public interface FeatureFlagService {

    /** Every flag key with its value. Kept for 5 seconds, and dropped when a flag is changed here. */
    Map<FeatureFlagKey, Boolean> enabledFlags();

    /** Every flag, read from the database (not from the 5 second copy), ordered by key. */
    List<FeatureFlag> list();

    /** Throws a 404 error when the database has no row for the key. */
    FeatureFlag get(FeatureFlagKey key);

    /** Throws a 404 error when the database has no row for the key. */
    FeatureFlag setEnabled(FeatureFlagKey key, boolean enabled, UUID adminId);
}
