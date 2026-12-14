package com.duckutils.core.service;

import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.lang.NonNull;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Collection;
import java.util.UUID;

@Component
@RequiredArgsConstructor
@Slf4j
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private final JwtService jwtService;
    private final UserDetailsService userDetailsService;

    @Override
    protected void doFilterInternal(
            @NonNull HttpServletRequest request,
            @NonNull HttpServletResponse response,
            @NonNull FilterChain filterChain
    ) throws ServletException, IOException {

        String authHeader = request.getHeader("Authorization");
        boolean hasBearerToken = StringUtils.hasText(authHeader) && authHeader.startsWith("Bearer ");
        boolean isAnonymous = SecurityContextHolder.getContext().getAuthentication() == null;

        if (hasBearerToken && isAnonymous) {
            String jwt = authHeader.substring(7);

            // stays null, and the request anonymous, when this is not a usable access token
            UserDetails userDetails = null;
            try {
                if (jwtService.isAccessToken(jwt)) {
                    userDetails = userDetailsService.loadUserByUsername(jwtService.extractUsername(jwt));
                }
            } catch (JwtException | IllegalArgumentException | UsernameNotFoundException e) {
                log.debug("Invalid access token: {}", e.getMessage());
            }

            // sign the user in for this request
            if (userDetails != null && userDetails.isEnabled() && jwtService.isTokenValid(jwt, userDetails)) {
                // an admin signed in as a user never keeps the admin role, even if the user became one
                UUID impersonator = jwtService.extractImpersonator(jwt);
                Collection<? extends GrantedAuthority> authorities = impersonator == null
                        ? userDetails.getAuthorities()
                        : userDetails.getAuthorities().stream()
                                .filter(authority -> !"ROLE_ADMIN".equals(authority.getAuthority()))
                                .toList();
                UsernamePasswordAuthenticationToken authToken = new UsernamePasswordAuthenticationToken(
                        userDetails,
                        null,
                        authorities
                );
                authToken.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                SecurityContextHolder.getContext().setAuthentication(authToken);

                // an admin has full access to the user's memory, so each such request is recorded, never its content
                String path = request.getServletPath();
                boolean isMemoryRequest = path.equals("/api/v1/memory") || path.startsWith("/api/v1/memory/");
                if (impersonator != null && isMemoryRequest && userDetails instanceof AuthenticatedUser user) {
                    log.info(
                            "Impersonated memory request: admin {}, user {}, {} {}",
                            impersonator,
                            user.getId(),
                            request.getMethod(),
                            path);
                }
            }
        }

        filterChain.doFilter(request, response);
    }
}
