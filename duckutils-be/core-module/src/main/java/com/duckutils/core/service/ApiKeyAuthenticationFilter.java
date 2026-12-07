package com.duckutils.core.service;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.lang.NonNull;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * Lets the agent service read storage with the shared X-API-Key header.
 * Not a bean on purpose: it is only added to the security filter chain.
 */
public class ApiKeyAuthenticationFilter extends OncePerRequestFilter {

    private static final String HEADER = "X-API-Key";
    private static final String ALLOWED_PREFIX = "/api/v1/storage/";

    private final String apiKey;

    public ApiKeyAuthenticationFilter(String apiKey) {
        this.apiKey = apiKey;
    }

    @Override
    protected void doFilterInternal(
            @NonNull HttpServletRequest request,
            @NonNull HttpServletResponse response,
            @NonNull FilterChain filterChain
    ) throws ServletException, IOException {

        if (isAgentRead(request)) {
            SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                    "agent-service", null, AuthorityUtils.createAuthorityList("ROLE_SERVICE")));
        }

        filterChain.doFilter(request, response);
    }

    private boolean isAgentRead(HttpServletRequest request) {
        String provided = request.getHeader(HEADER);
        return StringUtils.hasText(apiKey)
                && provided != null
                && "GET".equals(request.getMethod())
                && request.getServletPath().startsWith(ALLOWED_PREFIX)
                && MessageDigest.isEqual(
                        provided.getBytes(StandardCharsets.UTF_8), apiKey.getBytes(StandardCharsets.UTF_8));
    }
}
