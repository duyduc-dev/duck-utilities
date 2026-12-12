package com.duckutils.agent.services;

import com.duckutils.agent.dto.UserActivityResponse;

import java.util.UUID;

public interface UserActivityService {

    UserActivityResponse of(UUID userId);
}
