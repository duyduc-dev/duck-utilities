package com.duckutils.agent.repositories;

import com.duckutils.agent.entities.UsageUserLimit;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.UUID;

public interface UsageUserLimitRepository extends JpaRepository<UsageUserLimit, UUID> {
}
