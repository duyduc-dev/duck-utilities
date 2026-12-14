package com.duckutils.agent.repositories;

import com.duckutils.agent.entities.UsageWindow;
import org.springframework.data.jpa.repository.JpaRepository;
import com.duckutils.agent.entities.UsageWindowId;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface UsageWindowRepository extends JpaRepository<UsageWindow, UsageWindowId> {

    List<UsageWindow> findByIdUserIdIn(Collection<UUID> userIds);

    /**
     * Adds tokens to the window of the user, in one statement so that runs ending together all count. A window
     * that started at or before {@code overSince} is over, so a new one starts. {@code {h-schema}} is the schema
     * of the entities.
     */
    @Modifying
    @Query(value = """
            insert into {h-schema}usage_windows as w (user_id, scope, started_at, used)
            values (:userId, :scope, :now, :tokens)
            on conflict (user_id, scope) do update set
                started_at = case when w.started_at <= :overSince then excluded.started_at else w.started_at end,
                used = case when w.started_at <= :overSince then excluded.used else w.used + excluded.used end
            """, nativeQuery = true)
    void add(
            @Param("userId") UUID userId,
            @Param("scope") String scope,
            @Param("tokens") long tokens,
            @Param("now") Instant now,
            @Param("overSince") Instant overSince
    );
}
