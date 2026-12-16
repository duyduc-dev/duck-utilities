package com.duckutils.featureflag.enums;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class FeatureFlagAudienceTest {

    @Test
    void jsonShowsTheEnumNameAndReadsItBack() throws Exception {
        ObjectMapper json = new ObjectMapper();

        for (FeatureFlagAudience audience : FeatureFlagAudience.values()) {
            String written = json.writeValueAsString(audience);

            assertThat(written).isEqualTo("\"" + audience.name() + "\"");
            assertThat(json.readValue(written, FeatureFlagAudience.class)).isEqualTo(audience);
        }
    }

    @Test
    void hasTheThreeAudiences() {
        assertThat(FeatureFlagAudience.values())
                .containsExactly(FeatureFlagAudience.ALL, FeatureFlagAudience.ONLY_LISTED, FeatureFlagAudience.ALL_EXCEPT_LISTED);
    }
}
