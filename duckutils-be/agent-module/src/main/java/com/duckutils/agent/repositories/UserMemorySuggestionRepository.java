package com.duckutils.agent.repositories;

import com.duckutils.agent.entities.UserMemorySuggestion;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface UserMemorySuggestionRepository extends JpaRepository<UserMemorySuggestion, UUID> {

    /** Oldest first. */
    List<UserMemorySuggestion> findByUserIdOrderByCreatedAtAsc(UUID userId);

    List<UserMemorySuggestion> findByUserIdAndMessageIdInOrderByCreatedAtAsc(UUID userId, Collection<UUID> messageIds);

    Optional<UserMemorySuggestion> findByIdAndUserId(UUID id, UUID userId);

    /** Deleted at once, so that a newer one of the same title can be inserted after it. */
    @Modifying
    @Query("delete from UserMemorySuggestion s where s.userId = :userId and lower(s.title) = lower(:title)")
    void deleteByTitle(@Param("userId") UUID userId, @Param("title") String title);

    @Modifying
    @Query("delete from UserMemorySuggestion s where s.userId = :userId")
    void deleteAllOfUser(@Param("userId") UUID userId);
}
