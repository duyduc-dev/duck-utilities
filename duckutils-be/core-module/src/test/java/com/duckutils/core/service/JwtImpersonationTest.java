package com.duckutils.core.service;

import com.duckutils.core.config.JwtConfig;
import com.duckutils.usermanagement.entities.Role;
import com.duckutils.usermanagement.entities.User;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetailsService;

import java.util.Base64;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class JwtImpersonationTest {

    JwtService jwt;
    User target;
    UUID adminId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        SecurityContextHolder.clearContext();
        JwtConfig config = new JwtConfig();
        config.setSecret(Base64.getEncoder().encodeToString(new byte[32]));
        config.setExpiration(900_000);
        config.setRefreshExpiration(86_400_000);
        jwt = new JwtService(config);
        jwt.init();

        Role role = new Role();
        role.setName("ROLE_USER");
        target = User.builder().id(UUID.randomUUID()).email("ann@example.com").roles(new HashSet<>()).build();
        target.getRoles().add(role);
    }

    @Test
    void anImpersonationTokenNamesTheAdminAndTheUsersOwnTokenDoesNot() {
        String impersonation = jwt.generateImpersonationToken(target, adminId);
        String own = jwt.generateAccessToken(target);

        assertThat(jwt.extractImpersonator(impersonation)).isEqualTo(adminId);
        assertThat(jwt.extractUserId(impersonation)).isEqualTo(target.getId());
        assertThat(jwt.isAccessToken(impersonation)).isTrue();
        assertThat(jwt.extractImpersonator(own)).isNull();
    }

    @Test
    void anAdminRoleIsDroppedFromAnImpersonatedRequestButKeptOtherwise() throws Exception {
        UserDetailsService details = mock(UserDetailsService.class);
        when(details.loadUserByUsername("ann@example.com")).thenReturn(new AuthenticatedUser(
                target.getId(),
                "ann@example.com",
                "",
                true,
                List.of(new SimpleGrantedAuthority("ROLE_USER"), new SimpleGrantedAuthority("ROLE_ADMIN"))));
        JwtAuthenticationFilter filter = new JwtAuthenticationFilter(jwt, details);
        FilterChain chain = mock(FilterChain.class);

        MockHttpServletRequest impersonated = new MockHttpServletRequest();
        impersonated.addHeader("Authorization", "Bearer " + jwt.generateImpersonationToken(target, adminId));
        filter.doFilter(impersonated, new MockHttpServletResponse(), chain);
        var impersonatedRoles = SecurityContextHolder.getContext().getAuthentication().getAuthorities();
        SecurityContextHolder.clearContext();

        MockHttpServletRequest own = new MockHttpServletRequest();
        own.addHeader("Authorization", "Bearer " + jwt.generateAccessToken(target));
        filter.doFilter(own, new MockHttpServletResponse(), chain);
        var ownRoles = SecurityContextHolder.getContext().getAuthentication().getAuthorities();

        assertThat(impersonatedRoles).extracting("authority").containsExactly("ROLE_USER");
        assertThat(ownRoles).extracting("authority").containsExactlyInAnyOrder("ROLE_USER", "ROLE_ADMIN");
    }
}
