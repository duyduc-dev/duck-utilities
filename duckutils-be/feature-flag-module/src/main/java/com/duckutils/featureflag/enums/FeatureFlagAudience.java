package com.duckutils.featureflag.enums;

import com.fasterxml.jackson.annotation.JsonValue;

/** Who gets a flag that is enabled. The list of users belongs to the flag. */
public enum FeatureFlagAudience {

    ALL,
    ONLY_LISTED,
    ALL_EXCEPT_LISTED;

    /** The enum name, such as "ONLY_LISTED". */
    @JsonValue
    public String getText() {
        return name();
    }
}
