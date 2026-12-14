package com.duckutils.core.controller;

import com.duckutils.agent.dto.UsageLimitsResponse;
import com.duckutils.agent.dto.UsageResponse;
import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.core.facade.UsageFacade;
import com.duckutils.core.service.AuthenticatedUser;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/usage")
@RequiredArgsConstructor
@Tag(name = "Usage", description = "What the signed-in user did and stores")
public class UsageController {

    private final UsageFacade usageFacade;

    @GetMapping
    public ResponseDto<UsageResponse> usage(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestParam(required = false) String timeZone) {
        return ResponseDto.success(usageFacade.usage(user.getId(), timeZone));
    }

    /** The token limits, what is used of them and the resets the user can use. */
    @GetMapping("/limits")
    public ResponseDto<UsageLimitsResponse> limits(@AuthenticationPrincipal AuthenticatedUser user) {
        return ResponseDto.success(usageFacade.limits(user.getId()));
    }

    @PostMapping("/resets/{id}/use")
    public ResponseDto<UsageLimitsResponse> useReset(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestHeader("Authorization") String authorization,
            @PathVariable UUID id) {
        String accessToken = authorization.replaceFirst("^Bearer ", "");
        return ResponseDto.success(usageFacade.useReset(user.getId(), accessToken, id));
    }
}
