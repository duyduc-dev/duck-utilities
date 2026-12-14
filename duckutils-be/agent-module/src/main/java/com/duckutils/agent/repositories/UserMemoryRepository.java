package com.duckutils.agent.repositories;

import com.duckutils.agent.entities.UserMemory;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface UserMemoryRepository extends JpaRepository<UserMemory, UUID> {

    /** Oldest first. */
    List<UserMemory> findByUserIdOrderByCreatedAtAscIdAsc(UUID userId);

    Optional<UserMemory> findByIdAndUserId(UUID id, UUID userId);

    @Modifying
    @Query("delete from UserMemory m where m.userId = :userId")
    void deleteAllOfUser(@Param("userId") UUID userId);

    /** Held until the transaction ends, so that two writers cannot both take the last free place of a user. */
    @Query(value = "select id from {h-schema}users where id = :userId for no key update", nativeQuery = true)
    Optional<UUID> lockUser(@Param("userId") UUID userId);
}
