package com.duckutils.core.controller;

import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.core.facade.AdminServerFacade;
import com.fasterxml.jackson.databind.JsonNode;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Only for ROLE_ADMIN (see SecurityConfig). */
@RestController
@RequestMapping("/api/v1/admin")
@RequiredArgsConstructor
@Tag(name = "Admin server", description = "Server health")
public class AdminServerController {

    private final AdminServerFacade serverFacade;

    @GetMapping("/server-health")
    public ResponseDto<JsonNode> serverHealth() {
        return ResponseDto.success(serverFacade.serverHealth());
    }
}
