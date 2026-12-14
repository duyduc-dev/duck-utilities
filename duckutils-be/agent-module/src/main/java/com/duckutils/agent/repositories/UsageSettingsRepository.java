package com.duckutils.agent.repositories;

import com.duckutils.agent.entities.UsageSettings;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UsageSettingsRepository extends JpaRepository<UsageSettings, Short> {
}
