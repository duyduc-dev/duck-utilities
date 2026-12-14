package com.duckutils.agent.repositories;

import com.duckutils.agent.entities.UserMemoryVersion;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface UserMemoryVersionRepository extends JpaRepository<UserMemoryVersion, UUID> {

    /** Newest first. */
    List<UserMemoryVersion> findByUserIdAndMemoryIdOrderByReplacedAtDesc(UUID userId, UUID memoryId);

    /** Newest first. */
    List<UserMemoryVersion> findByUserIdOrderByReplacedAtDesc(UUID userId);

    Optional<UserMemoryVersion> findByIdAndUserId(UUID id, UUID userId);

    @Modifying
    @Query("delete from UserMemoryVersion v where v.userId = :userId")
    void deleteAllOfUser(@Param("userId") UUID userId);

    @Modifying
    @Query("delete from UserMemoryVersion v where v.replacedAt < :cutoff")
    int deleteOlderThan(@Param("cutoff") Instant cutoff);
}
