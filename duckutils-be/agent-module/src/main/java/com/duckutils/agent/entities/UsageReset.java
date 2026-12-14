package com.duckutils.agent.entities;

import com.duckutils.agent.enums.UsageResetScope;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

/** One chance, given by an admin, to clear a window. */
@Entity
@Table(name = "usage_resets")
@Getter
@Setter
public class UsageReset {

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Enumerated(EnumType.STRING)
    @Column(name = "scope", nullable = false, length = 10, updatable = false)
    private UsageResetScope scope;

    @Column(name = "expires_at", nullable = false, updatable = false)
    private Instant expiresAt;

    /** Null until the user uses it. */
    @Column(name = "used_at")
    private Instant usedAt;
}
