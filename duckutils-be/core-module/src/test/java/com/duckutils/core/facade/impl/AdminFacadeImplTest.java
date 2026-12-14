package com.duckutils.core.facade.impl;

import com.duckutils.agent.services.ConversationService;
import com.duckutils.agent.services.UserActivityService;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.core.dto.admin.AdminActor;
import com.duckutils.core.service.AuditService;
import com.duckutils.core.service.JwtService;
import com.duckutils.usermanagement.entities.Role;
import com.duckutils.usermanagement.entities.User;
import com.duckutils.usermanagement.repositories.AuditLogRepository;
import com.duckutils.usermanagement.repositories.RoleRepository;
import com.duckutils.usermanagement.repositories.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class AdminFacadeImplTest {

    @Mock UserRepository users;
    @Mock RoleRepository roles;
    @Mock AuditLogRepository auditLogs;
    @Mock AuditService audit;
    @Mock JwtService jwt;
    @Mock ConversationService conversations;
    @Mock UserActivityService activity;
    @Mock com.duckutils.agent.services.ConversationEventService events;

    AdminFacadeImpl facade;
    final AdminActor admin = new AdminActor(UUID.randomUUID(), "10.0.0.1", "test-agent");

    @BeforeEach
    void setUp() {
        facade = new AdminFacadeImpl(users, roles, auditLogs, audit, jwt, conversations, activity, new ObjectMapper(), events);
    }

    private static Role role(String name) {
        Role role = new Role();
        role.setId(UUID.randomUUID());
        role.setName(name);
        return role;
    }

    private User user(boolean active, String... roleNames) {
        User user = User.builder()
                .id(UUID.randomUUID())
                .email("ann@example.com")
                .isActive(active)
                .roles(new HashSet<>())
                .build();
        for (String name : roleNames) {
            user.getRoles().add(role(name));
        }
        when(users.findByIdWithRoles(user.getId())).thenReturn(Optional.of(user));
        return user;
    }

    @Test
    void anAdminCannotDeactivateOrChangeTheRolesOfThemselves() {
        assertThatThrownBy(() -> facade.setActive(admin, admin.id(), false)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> facade.setRoles(admin, admin.id(), Set.of("ROLE_USER"))).isInstanceOf(ApiException.class);

        verify(users, never()).save(any());
    }

    @Test
    void deactivatingAUserSavesItAndWritesTheAuditLog() {
        User target = user(true, "ROLE_USER");

        var result = facade.setActive(admin, target.getId(), false);

        assertThat(result.active()).isFalse();
        verify(users).save(target);
        verify(audit).record(admin, "USER_DEACTIVATED", "user", target.getId(), Map.of("active", true), Map.of("active", false));
    }

    @Test
    void settingTheStateTheUserAlreadyHasChangesAndLogsNothing() {
        User target = user(true, "ROLE_USER");

        facade.setActive(admin, target.getId(), true);

        verify(users, never()).save(any());
        verify(audit, never()).record(any(), any(), any(), any(), any(), any());
    }

    @Test
    void changingRolesLogsTheOldAndNewRoles() {
        User target = user(true, "ROLE_USER");
        when(roles.findByName("ROLE_USER")).thenReturn(Optional.of(role("ROLE_USER")));
        when(roles.findByName("ROLE_ADMIN")).thenReturn(Optional.of(role("ROLE_ADMIN")));

        var result = facade.setRoles(admin, target.getId(), Set.of("ROLE_USER", "ROLE_ADMIN"));

        assertThat(result.roles()).containsExactly("ROLE_ADMIN", "ROLE_USER");
        verify(audit).record(
                admin,
                "USER_ROLES_CHANGED",
                "user",
                target.getId(),
                Map.of("roles", List.of("ROLE_USER")),
                Map.of("roles", List.of("ROLE_ADMIN", "ROLE_USER")));
    }

    @Test
    void anUnknownRoleIsRefusedAndNothingIsSaved() {
        User target = user(true, "ROLE_USER");
        when(roles.findByName("ROLE_ROOT")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> facade.setRoles(admin, target.getId(), Set.of("ROLE_ROOT")))
                .isInstanceOf(ApiException.class);

        verify(users, never()).save(any());
    }

    @Test
    void impersonatingGivesATokenForTheUserAndLogsTheStart() {
        User target = user(true, "ROLE_USER");
        when(jwt.generateImpersonationToken(target, admin.id())).thenReturn("imp-token");
        when(jwt.getImpersonationExpiration()).thenReturn(3_600_000L);

        var result = facade.impersonate(admin, target.getId());

        assertThat(result.accessToken()).isEqualTo("imp-token");
        verify(audit).record(admin, "IMPERSONATION_START", "user", target.getId(), null, Map.of("email", "ann@example.com"));
    }

    @Test
    void youCannotSignInAsAnAdminAsYourselfOrAsADeactivatedUser() {
        User otherAdmin = user(true, "ROLE_USER", "ROLE_ADMIN");
        User inactive = user(false, "ROLE_USER");

        assertThatThrownBy(() -> facade.impersonate(admin, otherAdmin.getId())).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> facade.impersonate(admin, inactive.getId())).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> facade.impersonate(admin, admin.id())).isInstanceOf(ApiException.class);

        verify(jwt, never()).generateImpersonationToken(any(), any());
        verify(audit, never()).record(any(), any(), any(), any(), any(), any());
    }

    @Test
    void endingAnImpersonationIsLoggedForTheAdminBehindTheToken() {
        UUID target = UUID.randomUUID();
        when(jwt.extractImpersonator("token")).thenReturn(admin.id());
        when(jwt.extractUserId("token")).thenReturn(target);

        facade.endImpersonation("token", "10.0.0.1", "test-agent");

        verify(audit).record(eq(admin), eq("IMPERSONATION_END"), eq("user"), eq(target), eq(null), eq(null));
    }

    @Test
    void aTokenThatIsNotAnImpersonationCannotEndOne() {
        when(jwt.extractImpersonator("token")).thenReturn(null);

        assertThatThrownBy(() -> facade.endImpersonation("token", null, null)).isInstanceOf(ApiException.class);
    }

    @Test
    void theUserDetailSaysWhetherTheUserIsOnline() {
        User target = user(true, "ROLE_USER");
        assertThat(facade.getUser(target.getId()).user().online()).isFalse();

        when(events.isOnline(target.getId())).thenReturn(true);

        assertThat(facade.getUser(target.getId()).user().online()).isTrue();
    }

    @Test
    void readingAConversationIsLogged() {
        UUID conversationId = UUID.randomUUID();

        facade.getConversation(admin, conversationId);

        verify(conversations).getForAdmin(conversationId);
        verify(audit).record(admin, "ADMIN_VIEW_CONVERSATION", "conversation", conversationId, null, null);
    }
}
