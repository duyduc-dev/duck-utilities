package com.duckutils.core.facade;

import com.duckutils.core.dto.admin.AdminActor;
import com.duckutils.core.dto.featureflag.FeatureFlagResponse;
import com.duckutils.core.dto.featureflag.FeatureFlagsResponse;
import com.duckutils.featureflag.enums.FeatureFlagKey;

import java.util.List;

public interface FeatureFlagFacade {

    /** Every flag key with its value, for the frontend and the agent. */
    FeatureFlagsResponse getFlags();

    List<FeatureFlagResponse> list();

    /** A change is written to the audit log. Throws a 404 error when the database has no row for the key. */
    FeatureFlagResponse setEnabled(AdminActor actor, FeatureFlagKey key, boolean enabled);
}
