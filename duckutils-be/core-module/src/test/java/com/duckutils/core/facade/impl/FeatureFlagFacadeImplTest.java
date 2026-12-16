package com.duckutils.core.facade.impl;

import com.duckutils.core.dto.admin.AdminActor;
import com.duckutils.core.dto.featureflag.FeatureFlagResponse;
import com.duckutils.core.service.AuditService;
import com.duckutils.featureflag.entities.FeatureFlag;
import com.duckutils.featureflag.enums.FeatureFlagKey;
import com.duckutils.featureflag.services.FeatureFlagService;
import com.duckutils.usermanagement.entities.User;
import com.duckutils.usermanagement.repositories.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class FeatureFlagFacadeImplTest {

    FeatureFlagService featureFlags;
    UserRepository users;
    AuditService audit;
    FeatureFlagFacadeImpl facade;

    final AdminActor admin = new AdminActor(UUID.randomUUID(), "10.0.0.1", "test-agent");
    final User adminUser = User.builder().id(admin.id()).email("ann@example.com").build();
    FeatureFlag herdr;

    @BeforeEach
    void setUp() {
        featureFlags = mock(FeatureFlagService.class);
        users = mock(UserRepository.class);
        audit = mock(AuditService.class);
        facade = new FeatureFlagFacadeImpl(featureFlags, users, audit);

        herdr = FeatureFlag.builder()
                .id(UUID.randomUUID())
                .key("herdr_chat")
                .enabled(false)
                .description("Herdr route")
                .build();
        when(users.findById(admin.id())).thenReturn(Optional.of(adminUser));
    }

    @Test
    void changeIsAuditedWithOldAndNewValue() {
        FeatureFlag after = FeatureFlag.builder()
                .id(herdr.getId())
                .key("herdr_chat")
                .enabled(true)
                .description("Herdr route")
                .updatedBy(admin.id())
                .build();
        when(featureFlags.get(FeatureFlagKey.HERDR_CHAT)).thenReturn(herdr);
        when(featureFlags.setEnabled(FeatureFlagKey.HERDR_CHAT, true, admin.id())).thenReturn(after);

        FeatureFlagResponse response = facade.setEnabled(admin, FeatureFlagKey.HERDR_CHAT, true);

        verify(audit).record(
                admin,
                "FEATURE_FLAG_CHANGED",
                "FEATURE_FLAG",
                herdr.getId(),
                Map.of("enabled", false),
                Map.of("enabled", true));
        assertThat(response.key()).isEqualTo(FeatureFlagKey.HERDR_CHAT);
        assertThat(response.enabled()).isTrue();
        assertThat(response.updatedBy()).isEqualTo("ann@example.com");
    }

    @Test
    void listShowsTheAdminEmailOrNull() {
        FeatureFlag changed = FeatureFlag.builder()
                .id(UUID.randomUUID())
                .key("herdr_chat")
                .description("changed by an admin")
                .updatedBy(admin.id())
                .build();
        changed.setUpdatedAt(Instant.parse("2026-12-16T10:00:00Z"));
        when(featureFlags.list()).thenReturn(List.of(changed));
        when(users.findAllById(List.of(admin.id()))).thenReturn(List.of(adminUser));

        List<FeatureFlagResponse> flags = facade.list();

        assertThat(flags).extracting(FeatureFlagResponse::updatedBy).containsExactly("ann@example.com");
        assertThat(flags).extracting(FeatureFlagResponse::key).containsExactly(FeatureFlagKey.HERDR_CHAT);
    }

    @Test
    void getFlagsIsTheServiceMap() {
        when(featureFlags.enabledFlags()).thenReturn(Map.of(FeatureFlagKey.HERDR_CHAT, false));

        assertThat(facade.getFlags().flags()).isEqualTo(Map.of(FeatureFlagKey.HERDR_CHAT, false));
    }
}
