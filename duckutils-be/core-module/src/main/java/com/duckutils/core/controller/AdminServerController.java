package com.duckutils.core.controller;

import com.duckutils.common.dto.response.ResponseDto;
import com.duckutils.core.dto.admin.AdminActor;
import com.duckutils.core.facade.AdminServerFacade;
import com.duckutils.core.service.AuthenticatedUser;
import com.fasterxml.jackson.databind.JsonNode;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Only for ROLE_ADMIN (see SecurityConfig). */
@RestController
@RequestMapping("/api/v1/admin")
@RequiredArgsConstructor
@Tag(name = "Admin server", description = "Server health and the running Claude chat agents")
public class AdminServerController {

    private final AdminServerFacade serverFacade;

    @GetMapping("/server-health")
    public ResponseDto<JsonNode> serverHealth() {
        return ResponseDto.success(serverFacade.serverHealth());
    }

    @GetMapping("/claude-agents")
    public ResponseDto<JsonNode> claudeAgents() {
        return ResponseDto.success(serverFacade.claudeAgents());
    }

    @DeleteMapping("/claude-agents/{name}")
    public ResponseDto<Void> closeClaudeAgent(
            @AuthenticationPrincipal AuthenticatedUser admin, HttpServletRequest http, @PathVariable String name) {
        AdminActor actor = new AdminActor(admin.getId(), http.getRemoteAddr(), http.getHeader("User-Agent"));
        serverFacade.closeClaudeAgent(actor, name);
        return ResponseDto.success(null);
    }
}
