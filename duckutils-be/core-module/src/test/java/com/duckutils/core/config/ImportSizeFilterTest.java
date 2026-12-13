package com.duckutils.core.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.assertj.core.api.Assertions.assertThat;

class ImportSizeFilterTest {

    private final ImportSizeFilter filter = new ImportSizeFilter(new ObjectMapper());
    private final MockHttpServletResponse response = new MockHttpServletResponse();
    private final MockFilterChain chain = new MockFilterChain();

    private static MockHttpServletRequest request(int bytes) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/v1/conversations/import");
        request.setContent(new byte[bytes]);
        return request;
    }

    @Test
    void passesARequestWithinTheLimitOnWithItsBody() throws Exception {
        filter.doFilter(request(ImportSizeFilter.MAX_BYTES), response, chain);

        assertThat(chain.getRequest().getInputStream().readAllBytes()).hasSize(ImportSizeFilter.MAX_BYTES);
    }

    @Test
    void answers413ToALargerOne() throws Exception {
        filter.doFilter(request(ImportSizeFilter.MAX_BYTES + 1), response, chain);

        assertThat(chain.getRequest()).isNull();
        assertThat(response.getStatus()).isEqualTo(413);
        assertThat(response.getContentAsString()).contains("413000", "at most 20 MB");
    }
}
