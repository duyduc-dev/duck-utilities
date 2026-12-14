package com.duckutils.agent.entities;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

/** The latest window of a user and scope; it may be over. */
@Entity
@Table(name = "usage_windows")
@Getter
@Setter
public class UsageWindow {

    @EmbeddedId
    private UsageWindowId id;

    @Column(name = "started_at", nullable = false)
    private Instant startedAt;

    @Column(name = "used", nullable = false)
    private long used;
}
