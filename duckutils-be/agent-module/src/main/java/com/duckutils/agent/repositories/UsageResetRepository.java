package com.duckutils.agent.repositories;

import com.duckutils.agent.entities.UsageReset;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface UsageResetRepository extends JpaRepository<UsageReset, UUID> {

    /** The unused, unexpired resets of these users, the one that expires first first. */
    List<UsageReset> findByUserIdInAndUsedAtIsNullAndExpiresAtAfterOrderByExpiresAtAsc(
            Collection<UUID> userIds, Instant now);

    /** Takes a reset of the user. Returns 0 when it cannot be used, so it is never used twice. */
    @Modifying
    @Query("update UsageReset r set r.usedAt = :now "
            + "where r.id = :id and r.userId = :userId and r.usedAt is null and r.expiresAt > :now")
    int use(
            @Param("id") UUID id,
            @Param("userId") UUID userId,
            @Param("now") Instant now
    );
}
