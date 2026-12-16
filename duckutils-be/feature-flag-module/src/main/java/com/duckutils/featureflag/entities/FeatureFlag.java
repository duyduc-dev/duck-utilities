package com.duckutils.featureflag.entities;

import com.duckutils.common.entities.BaseEntity;
import com.duckutils.featureflag.enums.FeatureFlagAudience;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

@Entity
@Table(name = "feature_flags")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class FeatureFlag extends BaseEntity {

    @Id
    @GeneratedValue
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "flag_key", nullable = false, unique = true, length = 100)
    private String key;

    @Column(name = "enabled", nullable = false)
    private boolean enabled;

    @Column(name = "description", nullable = false, length = 500)
    private String description;

    /** Who gets the flag while it is enabled. */
    @Enumerated(EnumType.STRING)
    @Column(name = "audience", nullable = false, length = 20)
    @Builder.Default
    private FeatureFlagAudience audience = FeatureFlagAudience.ALL;

    /** The users of the list; empty for {@code ALL}. */
    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "feature_flag_users", joinColumns = @JoinColumn(name = "flag_id"))
    @Column(name = "user_id")
    @Builder.Default
    private Set<UUID> userIds = new HashSet<>();

    /** The admin who last changed it; empty for a change made in the database. */
    @Column(name = "updated_by")
    private UUID updatedBy;
}
