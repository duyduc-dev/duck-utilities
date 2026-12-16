package com.duckutils.core.controller;

import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.core.dto.featureflag.FeatureFlagsResponse;
import com.duckutils.core.facade.FeatureFlagFacade;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** For any logged-in user: the frontend reads the flags once per page load. */
@RestController
@RequestMapping("/api/v1/feature-flags")
@RequiredArgsConstructor
@Tag(name = "Feature flags", description = "Which features are turned on")
public class FeatureFlagController {

    private final FeatureFlagFacade featureFlagFacade;

    @GetMapping
    public ResponseDto<FeatureFlagsResponse> flags() {
        return ResponseDto.success(featureFlagFacade.getFlags());
    }
}
