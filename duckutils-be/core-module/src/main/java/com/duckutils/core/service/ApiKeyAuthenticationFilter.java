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
 * Lets the agent service read storage, upload files, send webhooks and make and read artifacts with the shared
 * X-API-Key header, search past chats for a running reply, and read the feature flags.
 * Not a bean on purpose: it is only added to the security filter chain.
 */
public class ApiKeyAuthenticationFilter extends OncePerRequestFilter {

    private static final String HEADER = "X-API-Key";
    private static final String ALLOWED_PREFIX = "/api/v1/storage/";

    private static final String UPLOAD_PATH = "/api/v1/storage/objects";
    private static final String WEBHOOK_PATH = "/api/v1/internal/webhooks";
    private static final String ARTIFACTS_PATH = "/api/v1/internal/artifacts";
    private static final String CHAT_SEARCH_PATH = "/api/v1/internal/conversations/search";
    private static final String FEATURE_FLAGS_PATH = "/api/v1/internal/feature-flags";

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

        // the agent may only read storage, upload files, send webhooks, make, read and change artifacts, search chats, and read the feature flags
        String path = request.getServletPath();
        boolean isRead = "GET".equals(request.getMethod()) && path.startsWith(ALLOWED_PREFIX);
        boolean isUpload = "POST".equals(request.getMethod()) && UPLOAD_PATH.equals(path);
        boolean isWebhook = "POST".equals(request.getMethod()) && WEBHOOK_PATH.equals(path);
        boolean isArtifactCreate = "POST".equals(request.getMethod()) && ARTIFACTS_PATH.equals(path);
        boolean isArtifactRead = "GET".equals(request.getMethod()) && path.startsWith(ARTIFACTS_PATH + "/");
        boolean isArtifactUpdate = "PUT".equals(request.getMethod()) && path.startsWith(ARTIFACTS_PATH + "/");

        // compared in constant time, so the key cannot be guessed from the response time
        String provided = request.getHeader(HEADER);
        boolean hasValidKey = StringUtils.hasText(apiKey)
                && provided != null
                && MessageDigest.isEqual(
                        provided.getBytes(StandardCharsets.UTF_8),
                        apiKey.getBytes(StandardCharsets.UTF_8));

        boolean isChatSearch = "GET".equals(request.getMethod()) && CHAT_SEARCH_PATH.equals(path);
        boolean isFeatureFlagsRead = "GET".equals(request.getMethod()) && FEATURE_FLAGS_PATH.equals(path);

        if (hasValidKey && (isRead || isUpload || isWebhook || isArtifactCreate || isArtifactRead
                || isArtifactUpdate || isChatSearch || isFeatureFlagsRead)) {
            SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                    "agent-service",
                    null,
                    AuthorityUtils.createAuthorityList("ROLE_SERVICE")));
        }

        filterChain.doFilter(request, response);
    }
}
