package com.duckutils.core.dto.admin;

import com.duckutils.agent.dto.UserActivityResponse;

public record AdminUserDetailResponse(AdminUserResponse user, UserActivityResponse activity) {
}
