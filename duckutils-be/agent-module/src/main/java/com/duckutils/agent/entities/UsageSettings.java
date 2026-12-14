package com.duckutils.agent.entities;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

/** The default limits, in the only row of the table. */
@Entity
@Table(name = "usage_settings")
@Getter
@Setter
public class UsageSettings {

    public static final short ID = 1;

    @Id
    private Short id;

    @Column(name = "session_token_limit")
    private Long sessionTokenLimit;

    @Column(name = "weekly_token_limit")
    private Long weeklyTokenLimit;
}
