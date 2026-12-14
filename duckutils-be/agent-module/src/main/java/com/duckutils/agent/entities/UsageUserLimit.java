package com.duckutils.agent.entities;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.util.UUID;

/** The limits of a user who does not have the default ones. */
@Entity
@Table(name = "usage_user_limits")
@Getter
@Setter
public class UsageUserLimit {

    @Id
    @Column(name = "user_id")
    private UUID userId;

    @Column(name = "session_token_limit")
    private Long sessionTokenLimit;

    @Column(name = "weekly_token_limit")
    private Long weeklyTokenLimit;
}
