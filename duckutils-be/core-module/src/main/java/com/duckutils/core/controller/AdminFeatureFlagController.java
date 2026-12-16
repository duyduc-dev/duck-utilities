package com.duckutils.core.controller;

import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.core.dto.admin.AdminActor;
import com.duckutils.core.dto.featureflag.FeatureFlagResponse;
import com.duckutils.core.dto.featureflag.UpdateFeatureFlagRequest;
import com.duckutils.core.facade.FeatureFlagFacade;
import com.duckutils.core.service.AuthenticatedUser;
import com.duckutils.featureflag.enums.FeatureFlagKey;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Only for ROLE_ADMIN (see SecurityConfig). */
@RestController
@RequestMapping("/api/v1/admin/feature-flags")
@RequiredArgsConstructor
@Tag(name = "Admin feature flags", description = "Turn features on and off")
public class AdminFeatureFlagController {

    private final FeatureFlagFacade featureFlagFacade;

    @GetMapping
    public ResponseDto<List<FeatureFlagResponse>> list() {
        return ResponseDto.success(featureFlagFacade.list());
    }

    @PutMapping("/{key}")
    public ResponseDto<FeatureFlagResponse> update(
            @AuthenticationPrincipal AuthenticatedUser admin,
            HttpServletRequest http,
            @PathVariable String key,
            @Valid @RequestBody UpdateFeatureFlagRequest request) {
        // a text that is not the text of a flag is a key that does not exist
        FeatureFlagKey flagKey = FeatureFlagKey.fromText(key)
                .orElseThrow(() -> new ApiException(ResponseStatus.NOT_FOUND, "Feature flag not found: " + key));

        AdminActor actor = new AdminActor(admin.getId(), http.getRemoteAddr(), http.getHeader("User-Agent"));
        return ResponseDto.success(featureFlagFacade.update(
                actor,
                flagKey,
                request.enabled(),
                request.audience(),
                request.userIds() == null ? Set.of() : new HashSet<>(request.userIds())));
    }
}
