package com.duckutils.featureflag.enums;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class FeatureFlagKeyTest {

    @Test
    void readsAKeyFromItsText() {
        assertThat(FeatureFlagKey.fromText("herdr_chat")).contains(FeatureFlagKey.HERDR_CHAT);
        assertThat(FeatureFlagKey.fromText("browser_tools")).contains(FeatureFlagKey.BROWSER_TOOLS);
    }

    @Test
    void anUnknownTextIsEmpty() {
        assertThat(FeatureFlagKey.fromText("nope")).isEmpty();
        assertThat(FeatureFlagKey.fromText("HERDR_CHAT")).isEmpty();
        assertThat(FeatureFlagKey.fromText(null)).isEmpty();
    }

    @Test
    void jsonShowsTheTextAsValueAndAsMapKey() throws Exception {
        ObjectMapper json = new ObjectMapper();

        assertThat(json.writeValueAsString(FeatureFlagKey.HERDR_CHAT)).isEqualTo("\"herdr_chat\"");
        assertThat(json.writeValueAsString(FeatureFlagKey.BROWSER_TOOLS)).isEqualTo("\"browser_tools\"");
        assertThat(json.writeValueAsString(new java.util.TreeMap<>(Map.of(
                FeatureFlagKey.HERDR_CHAT, false,
                FeatureFlagKey.BROWSER_TOOLS, true))))
                .isEqualTo("{\"herdr_chat\":false,\"browser_tools\":true}");
    }
}
