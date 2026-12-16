package com.duckutils.core.controller;

import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.core.dto.featureflag.FeatureFlagsResponse;
import com.duckutils.core.facade.FeatureFlagFacade;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/**
 * Called by the agent with the internal API key. With {@code userId}, the values for that user; without it, for a
 * user who is in no list. A userId that is not a UUID is a 400 error.
 */
@RestController
@RequestMapping("/api/v1/internal/feature-flags")
@RequiredArgsConstructor
@Tag(name = "Agent feature flags", description = "Called by the agent service with the internal API key")
public class FeatureFlagInternalController {

    private final FeatureFlagFacade featureFlagFacade;

    @GetMapping
    public ResponseDto<FeatureFlagsResponse> flags(@RequestParam(required = false) UUID userId) {
        return ResponseDto.success(featureFlagFacade.getFlags(userId));
    }
}
