package com.duckutils.core.facade.impl;

import com.duckutils.core.dto.admin.AdminActor;
import com.duckutils.core.dto.featureflag.FeatureFlagResponse;
import com.duckutils.core.dto.featureflag.FeatureFlagsResponse;
import com.duckutils.core.facade.FeatureFlagFacade;
import com.duckutils.core.service.AuditService;
import com.duckutils.featureflag.entities.FeatureFlag;
import com.duckutils.featureflag.enums.FeatureFlagKey;
import com.duckutils.featureflag.services.FeatureFlagService;
import com.duckutils.usermanagement.entities.User;
import com.duckutils.usermanagement.repositories.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class FeatureFlagFacadeImpl implements FeatureFlagFacade {

    private final FeatureFlagService featureFlags;
    private final UserRepository users;
    private final AuditService audit;

    @Override
    public FeatureFlagsResponse getFlags() {
        return new FeatureFlagsResponse(featureFlags.enabledFlags());
    }

    @Override
    @Transactional(readOnly = true)
    public List<FeatureFlagResponse> list() {
        List<FeatureFlag> found = featureFlags.list();

        // the emails of the admins who changed a flag, in one query
        List<UUID> adminIds = found.stream().map(FeatureFlag::getUpdatedBy).filter(id -> id != null).distinct().toList();
        Map<UUID, String> emails = new HashMap<>();
        for (User admin : users.findAllById(adminIds)) {
            emails.put(admin.getId(), admin.getEmail());
        }

        return found.stream()
                .map(flag -> toResponse(flag, emails.get(flag.getUpdatedBy())))
                .toList();
    }

    @Override
    @Transactional
    public FeatureFlagResponse setEnabled(AdminActor actor, FeatureFlagKey key, boolean enabled) {
        boolean was = featureFlags.get(key).isEnabled();
        FeatureFlag flag = featureFlags.setEnabled(key, enabled, actor.id());

        audit.record(
                actor,
                "FEATURE_FLAG_CHANGED",
                "FEATURE_FLAG",
                flag.getId(),
                Map.of("enabled", was),
                Map.of("enabled", enabled));

        String adminEmail = users.findById(actor.id()).map(User::getEmail).orElse(null);
        return toResponse(flag, adminEmail);
    }

    private static FeatureFlagResponse toResponse(FeatureFlag flag, String adminEmail) {
        return new FeatureFlagResponse(
                FeatureFlagKey.fromText(flag.getKey()).orElseThrow(),
                flag.isEnabled(),
                flag.getDescription(),
                flag.getUpdatedAt(),
                adminEmail);
    }
}
