package com.duckutils.agent.repositories;

import com.duckutils.agent.entities.UserMemorySettings;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface UserMemorySettingsRepository extends JpaRepository<UserMemorySettings, UUID> {
}
