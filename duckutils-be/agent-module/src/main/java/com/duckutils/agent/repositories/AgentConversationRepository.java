package com.duckutils.agent.repositories;

import com.duckutils.agent.entities.AgentConversation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AgentConversationRepository extends JpaRepository<AgentConversation, UUID> {

    Optional<AgentConversation> findByIdAndUserId(UUID id, UUID userId);

    List<AgentConversation> findByUserIdOrderByUpdatedAtDesc(UUID userId);

    long countByUserId(UUID userId);

    /** {@code pattern} is a lower-case LIKE pattern whose wildcards the caller has escaped with '\'. */
    @Query("""
            select c from AgentConversation c
            where c.userId = :userId and lower(c.title) like :pattern escape '\\'
            order by c.updatedAt desc
            """)
    List<AgentConversation> searchByTitle(@Param("userId") UUID userId, @Param("pattern") String pattern);

    @Modifying
    @Query("update AgentConversation c set c.updatedAt = :now where c.id = :id")
    int touch(@Param("id") UUID id, @Param("now") Instant now);

    /** Sets the title only while it is still the default, so a title never replaces another. */
    @Modifying
    @Query("update AgentConversation c set c.title = :title, c.updatedAt = :now "
            + "where c.id = :id and c.title = :defaultTitle")
    int setTitleIfDefault(
            @Param("id") UUID id,
            @Param("title") String title,
            @Param("defaultTitle") String defaultTitle,
            @Param("now") Instant now
    );
}
