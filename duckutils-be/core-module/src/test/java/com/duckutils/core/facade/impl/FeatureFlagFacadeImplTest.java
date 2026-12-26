package com.duckutils.core.facade.impl;

import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.core.dto.admin.AdminActor;
import com.duckutils.core.dto.featureflag.FeatureFlagResponse;
import com.duckutils.core.service.AuditService;
import com.duckutils.featureflag.entities.FeatureFlag;
import com.duckutils.featureflag.enums.FeatureFlagAudience;
import com.duckutils.featureflag.enums.FeatureFlagKey;
import com.duckutils.featureflag.services.FeatureFlagService;
import com.duckutils.usermanagement.entities.User;
import com.duckutils.usermanagement.repositories.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class FeatureFlagFacadeImplTest {

    FeatureFlagService featureFlags;
    UserRepository users;
    AuditService audit;
    FeatureFlagFacadeImpl facade;

    final AdminActor admin = new AdminActor(UUID.randomUUID(), "10.0.0.1", "test-agent");
    final User adminUser = User.builder().id(admin.id()).email("ann@example.com").build();
    final User bob = User.builder().id(UUID.randomUUID()).email("bob@example.com").firstName("Bob").lastName("Lee").build();
    final User cat = User.builder().id(UUID.randomUUID()).email("cat@example.com").build();
    FeatureFlag herdr;

    @BeforeEach
    void setUp() {
        featureFlags = mock(FeatureFlagService.class);
        users = mock(UserRepository.class);
        audit = mock(AuditService.class);
        facade = new FeatureFlagFacadeImpl(featureFlags, users, audit);

        herdr = FeatureFlag.builder()
                .id(UUID.randomUUID())
                .key("claude_agent")
                .enabled(false)
                .description("Herdr route")
                .build();
        when(featureFlags.get(FeatureFlagKey.CLAUDE_AGENT)).thenReturn(herdr);
        when(users.findById(admin.id())).thenReturn(Optional.of(adminUser));
    }

    private FeatureFlag after(boolean enabled, FeatureFlagAudience audience, Set<UUID> userIds) {
        return FeatureFlag.builder()
                .id(herdr.getId())
                .key("claude_agent")
                .enabled(enabled)
                .description("Herdr route")
                .audience(audience)
                .userIds(new HashSet<>(userIds))
                .updatedBy(admin.id())
                .build();
    }

    @Test
    void changeIsAuditedWithOldAndNewEnabledAudienceAndUsers() {
        herdr.setAudience(FeatureFlagAudience.ALL_EXCEPT_LISTED);
        herdr.setUserIds(new HashSet<>(Set.of(cat.getId())));
        Set<UUID> wanted = Set.of(bob.getId());
        when(users.findAllById(wanted)).thenReturn(List.of(bob));
        when(users.findAllById(Set.of(bob.getId(), admin.id()))).thenReturn(List.of(bob, adminUser));
        when(featureFlags.update(FeatureFlagKey.CLAUDE_AGENT, true, FeatureFlagAudience.ONLY_LISTED, wanted, admin.id()))
                .thenReturn(after(true, FeatureFlagAudience.ONLY_LISTED, wanted));

        FeatureFlagResponse response = facade.update(
                admin, FeatureFlagKey.CLAUDE_AGENT, true, FeatureFlagAudience.ONLY_LISTED, wanted);

        verify(audit).record(
                admin,
                "FEATURE_FLAG_CHANGED",
                "FEATURE_FLAG",
                herdr.getId(),
                Map.of(
                        "enabled", false,
                        "audience", FeatureFlagAudience.ALL_EXCEPT_LISTED,
                        "userIds", List.of(cat.getId().toString())),
                Map.of(
                        "enabled", true,
                        "audience", FeatureFlagAudience.ONLY_LISTED,
                        "userIds", List.of(bob.getId().toString())));
        assertThat(response.key()).isEqualTo(FeatureFlagKey.CLAUDE_AGENT);
        assertThat(response.enabled()).isTrue();
        assertThat(response.audience()).isEqualTo(FeatureFlagAudience.ONLY_LISTED);
        assertThat(response.updatedBy()).isEqualTo("ann@example.com");
        assertThat(response.users()).extracting("email", "name").containsExactly(
                org.assertj.core.groups.Tuple.tuple("bob@example.com", "Bob Lee"));
    }

    @Test
    void aUserIdThatIsNotAUserIsABadRequestAndNothingIsChanged() {
        Set<UUID> wanted = Set.of(bob.getId(), UUID.randomUUID());
        when(users.findAllById(wanted)).thenReturn(List.of(bob));

        assertThatThrownBy(() -> facade.update(
                admin, FeatureFlagKey.CLAUDE_AGENT, true, FeatureFlagAudience.ONLY_LISTED, wanted))
                .isInstanceOfSatisfying(ApiException.class,
                        e -> assertThat(e.getResponseStatus()).isEqualTo(ResponseStatus.BAD_REQUEST));

        verify(featureFlags, never()).update(any(), org.mockito.ArgumentMatchers.anyBoolean(), any(), any(), any());
        verify(audit, never()).record(any(), any(), any(), any(), any(), any());
    }

    @Test
    void forAllTheUserIdsAreIgnoredEvenWhenUnknown() {
        Set<UUID> unknown = Set.of(UUID.randomUUID());
        when(featureFlags.update(FeatureFlagKey.CLAUDE_AGENT, true, FeatureFlagAudience.ALL, Set.of(), admin.id()))
                .thenReturn(after(true, FeatureFlagAudience.ALL, Set.of()));

        FeatureFlagResponse response = facade.update(
                admin, FeatureFlagKey.CLAUDE_AGENT, true, FeatureFlagAudience.ALL, unknown);

        assertThat(response.users()).isEmpty();
        verify(featureFlags).update(FeatureFlagKey.CLAUDE_AGENT, true, FeatureFlagAudience.ALL, Set.of(), admin.id());
    }

    @Test
    void anUnknownKeyIsNotFoundEvenWithBadUserIds() {
        when(featureFlags.get(FeatureFlagKey.BROWSER_TOOLS))
                .thenThrow(new ApiException(ResponseStatus.NOT_FOUND, "Feature flag not found: browser_tools"));

        assertThatThrownBy(() -> facade.update(
                admin, FeatureFlagKey.BROWSER_TOOLS, true, FeatureFlagAudience.ONLY_LISTED, Set.of(UUID.randomUUID())))
                .isInstanceOfSatisfying(ApiException.class,
                        e -> assertThat(e.getResponseStatus()).isEqualTo(ResponseStatus.NOT_FOUND));
    }

    @Test
    void listShowsAudienceUsersAndTheAdminEmailOrNull() {
        FeatureFlag changed = FeatureFlag.builder()
                .id(UUID.randomUUID())
                .key("claude_agent")
                .description("changed by an admin")
                .audience(FeatureFlagAudience.ONLY_LISTED)
                .userIds(new HashSet<>(Set.of(cat.getId(), bob.getId())))
                .updatedBy(admin.id())
                .build();
        changed.setUpdatedAt(Instant.parse("2026-12-16T10:00:00Z"));
        FeatureFlag untouched = FeatureFlag.builder()
                .id(UUID.randomUUID())
                .key("browser_tools")
                .description("never changed")
                .build();
        when(featureFlags.list()).thenReturn(List.of(changed, untouched));
        when(users.findAllById(org.mockito.ArgumentMatchers.<Iterable<UUID>>any()))
                .thenReturn(List.of(adminUser, bob, cat));

        List<FeatureFlagResponse> flags = facade.list();

        assertThat(flags).extracting(FeatureFlagResponse::updatedBy).containsExactly("ann@example.com", null);
        assertThat(flags).extracting(FeatureFlagResponse::audience)
                .containsExactly(FeatureFlagAudience.ONLY_LISTED, FeatureFlagAudience.ALL);
        // sorted by email; a user without a name has an empty name
        assertThat(flags.get(0).users()).extracting("email", "name").containsExactly(
                org.assertj.core.groups.Tuple.tuple("bob@example.com", "Bob Lee"),
                org.assertj.core.groups.Tuple.tuple("cat@example.com", ""));
        assertThat(flags.get(1).users()).isEmpty();
    }

    @Test
    void getFlagsIsTheServiceMapForThatUser() {
        UUID userId = UUID.randomUUID();
        when(featureFlags.enabledFlags(userId)).thenReturn(Map.of(FeatureFlagKey.CLAUDE_AGENT, true));

        assertThat(facade.getFlags(userId).flags()).isEqualTo(Map.of(FeatureFlagKey.CLAUDE_AGENT, true));
    }

    @Test
    void getFlagsWithoutAUserAsksForAUserInNoList() {
        when(featureFlags.enabledFlags(null)).thenReturn(Map.of(FeatureFlagKey.CLAUDE_AGENT, false));

        assertThat(facade.getFlags(null).flags()).isEqualTo(Map.of(FeatureFlagKey.CLAUDE_AGENT, false));
    }
}
