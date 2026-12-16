package com.duckutils.featureflag.services.impl;

import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.featureflag.entities.FeatureFlag;
import com.duckutils.featureflag.enums.FeatureFlagKey;
import com.duckutils.featureflag.repositories.FeatureFlagRepository;
import com.duckutils.featureflag.services.FeatureFlagService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Clock;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Service
public class FeatureFlagServiceImpl implements FeatureFlagService {

    private static final long CACHE_MILLIS = 5_000;

    private final FeatureFlagRepository flags;
    private final Clock clock;

    // keys of rows that are not in the enum, so each is logged once
    private final Set<String> warnedKeys = ConcurrentHashMap.newKeySet();

    private volatile Map<FeatureFlagKey, Boolean> cachedFlags;
    private volatile long cachedAtMillis;

    @Autowired
    public FeatureFlagServiceImpl(FeatureFlagRepository flags) {
        this(flags, Clock.systemUTC());
    }

    FeatureFlagServiceImpl(FeatureFlagRepository flags, Clock clock) {
        this.flags = flags;
        this.clock = clock;
    }

    @Override
    public Map<FeatureFlagKey, Boolean> enabledFlags() {
        // the copy is used while it is younger than 5 seconds
        Map<FeatureFlagKey, Boolean> current = cachedFlags;
        boolean isFresh = current != null && clock.millis() - cachedAtMillis < CACHE_MILLIS;
        if (isFresh) {
            return current;
        }

        Map<FeatureFlagKey, Boolean> loaded = new EnumMap<>(FeatureFlagKey.class);
        for (FeatureFlag flag : knownFlags(flags.findAll())) {
            loaded.put(FeatureFlagKey.fromText(flag.getKey()).orElseThrow(), flag.isEnabled());
        }
        Map<FeatureFlagKey, Boolean> copy = Map.copyOf(loaded);
        cachedAtMillis = clock.millis();
        cachedFlags = copy;
        return copy;
    }

    @Override
    @Transactional(readOnly = true)
    public List<FeatureFlag> list() {
        return knownFlags(flags.findAll(Sort.by("key")));
    }

    @Override
    @Transactional(readOnly = true)
    public FeatureFlag get(FeatureFlagKey key) {
        return flags.findByKey(key.getText())
                .orElseThrow(() -> new ApiException(ResponseStatus.NOT_FOUND, "Feature flag not found: " + key.getText()));
    }

    @Override
    @Transactional
    public FeatureFlag setEnabled(FeatureFlagKey key, boolean enabled, UUID adminId) {
        FeatureFlag flag = flags.findByKey(key.getText())
                .orElseThrow(() -> new ApiException(ResponseStatus.NOT_FOUND, "Feature flag not found: " + key.getText()));
        flag.setEnabled(enabled);
        flag.setUpdatedBy(adminId);
        FeatureFlag saved = flags.saveAndFlush(flag);

        // Dropped after the commit: dropped before it, a read could keep the old value for 5 more seconds
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    cachedFlags = null;
                }
            });
        } else {
            cachedFlags = null;
        }
        return saved;
    }

    /** The rows whose key is in the enum. Any other row is skipped, with one warning per key. */
    private List<FeatureFlag> knownFlags(List<FeatureFlag> rows) {
        return rows.stream()
                .filter(row -> {
                    boolean isKnown = FeatureFlagKey.fromText(row.getKey()).isPresent();
                    if (!isKnown && warnedKeys.add(row.getKey())) {
                        log.warn("Feature flag '{}' is in the database but not in FeatureFlagKey, so it is ignored", row.getKey());
                    }
                    return isKnown;
                })
                .toList();
    }
}
