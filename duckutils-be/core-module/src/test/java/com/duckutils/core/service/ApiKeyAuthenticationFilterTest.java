package com.duckutils.core.service;

import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

class ApiKeyAuthenticationFilterTest {

    static final String KEY = "shared-secret";
    final ApiKeyAuthenticationFilter filter = new ApiKeyAuthenticationFilter(KEY);

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    private boolean authenticated(String method, String path, String key) throws Exception {
        SecurityContextHolder.clearContext();
        MockHttpServletRequest request = new MockHttpServletRequest(method, path);
        request.setServletPath(path);
        if (key != null) {
            request.addHeader("X-API-Key", key);
        }
        filter.doFilter(request, new MockHttpServletResponse(), mock(FilterChain.class));
        return SecurityContextHolder.getContext().getAuthentication() != null;
    }

    @Test
    void theAgentKeyMayMakeReadAndChangeArtifactsAndNothingElseOfThem() throws Exception {
        assertThat(authenticated("POST", "/api/v1/internal/artifacts", KEY)).isTrue();
        assertThat(authenticated("GET", "/api/v1/internal/artifacts/7d1c6a3e-0000-0000-0000-000000000001", KEY)).isTrue();
        assertThat(authenticated("PUT", "/api/v1/internal/artifacts/7d1c6a3e-0000-0000-0000-000000000001", KEY)).isTrue();

        // no listing, no delete, no write without an id
        assertThat(authenticated("GET", "/api/v1/internal/artifacts", KEY)).isFalse();
        assertThat(authenticated("DELETE", "/api/v1/internal/artifacts/7d1c6a3e-0000-0000-0000-000000000001", KEY)).isFalse();
        assertThat(authenticated("PUT", "/api/v1/internal/artifacts", KEY)).isFalse();
    }

    @Test
    void theAgentKeyDoesNotOpenTheUsersOwnArtifactApi() throws Exception {
        assertThat(authenticated("GET", "/api/v1/artifacts", KEY)).isFalse();
        assertThat(authenticated("POST", "/api/v1/artifacts", KEY)).isFalse();
        assertThat(authenticated("PUT", "/api/v1/artifacts/7d1c6a3e-0000-0000-0000-000000000001", KEY)).isFalse();
        assertThat(authenticated("POST", "/api/v1/artifacts/7d1c6a3e-0000-0000-0000-000000000001/restore", KEY)).isFalse();
    }

    @Test
    void aWrongOrMissingKeyOpensNothing() throws Exception {
        assertThat(authenticated("POST", "/api/v1/internal/artifacts", "wrong")).isFalse();
        assertThat(authenticated("POST", "/api/v1/internal/artifacts", null)).isFalse();
    }

    @Test
    void theAgentKeyOpensTheChatSearchForReadingOnly() throws Exception {
        assertThat(authenticated("GET", "/api/v1/internal/conversations/search", KEY)).isTrue();
        assertThat(authenticated("GET", "/api/v1/internal/conversations/search", "wrong")).isFalse();
        assertThat(authenticated("POST", "/api/v1/internal/conversations/search", KEY)).isFalse();
        assertThat(authenticated("GET", "/api/v1/conversations", KEY)).isFalse();
        assertThat(authenticated("GET", "/api/v1/memory/documents", KEY)).isFalse();
    }

    @Test
    void theAgentKeyMayReadTheFeatureFlagsAsTheServiceRole() throws Exception {
        assertThat(authenticated("GET", "/api/v1/internal/feature-flags", KEY)).isTrue();
        assertThat(SecurityContextHolder.getContext().getAuthentication().getAuthorities())
                .extracting(Object::toString)
                .containsExactly("ROLE_SERVICE");
    }

    @Test
    void theFeatureFlagsAreForReadingOnlyAndNeedTheRightKey() throws Exception {
        assertThat(authenticated("POST", "/api/v1/internal/feature-flags", KEY)).isFalse();
        assertThat(authenticated("PUT", "/api/v1/internal/feature-flags", KEY)).isFalse();
        assertThat(authenticated("GET", "/api/v1/internal/feature-flags", "wrong")).isFalse();
        assertThat(authenticated("GET", "/api/v1/internal/feature-flags", null)).isFalse();

        // only that exact path, not the user's or the admin's flags
        assertThat(authenticated("GET", "/api/v1/internal/feature-flags/claude_agent", KEY)).isFalse();
        assertThat(authenticated("GET", "/api/v1/feature-flags", KEY)).isFalse();
        assertThat(authenticated("GET", "/api/v1/admin/feature-flags", KEY)).isFalse();
    }

    @Test
    void aQueryStringDoesNotBreakTheFeatureFlagsPath() throws Exception {
        SecurityContextHolder.clearContext();
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/internal/feature-flags");
        request.setServletPath("/api/v1/internal/feature-flags");
        request.setQueryString("userId=7d1c6a3e-0000-0000-0000-000000000001");
        request.addParameter("userId", "7d1c6a3e-0000-0000-0000-000000000001");
        request.addHeader("X-API-Key", KEY);

        filter.doFilter(request, new MockHttpServletResponse(), mock(FilterChain.class));

        assertThat(SecurityContextHolder.getContext().getAuthentication().getAuthorities())
                .extracting(Object::toString)
                .containsExactly("ROLE_SERVICE");
    }

    @Test
    void theEarlierAgentCallsStillWork() throws Exception {
        assertThat(authenticated("GET", "/api/v1/storage/buckets", KEY)).isTrue();
        assertThat(authenticated("POST", "/api/v1/storage/objects", KEY)).isTrue();
        assertThat(authenticated("POST", "/api/v1/internal/webhooks", KEY)).isTrue();
    }
}
