package com.duckutils.core.facade.impl;

import com.duckutils.common.dto.response.ResponseStatus;
import com.duckutils.common.exceptions.ApiException;
import com.duckutils.core.dto.admin.AdminActor;
import com.duckutils.core.dto.featureflag.FeatureFlagResponse;
import com.duckutils.core.dto.featureflag.FeatureFlagUserResponse;
import com.duckutils.core.dto.featureflag.FeatureFlagsResponse;
import com.duckutils.core.facade.FeatureFlagFacade;
import com.duckutils.core.service.AuditService;
import com.duckutils.featureflag.entities.FeatureFlag;
import com.duckutils.featureflag.enums.FeatureFlagAudience;
import com.duckutils.featureflag.enums.FeatureFlagKey;
import com.duckutils.featureflag.services.FeatureFlagService;
import com.duckutils.usermanagement.entities.User;
import com.duckutils.usermanagement.repositories.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class FeatureFlagFacadeImpl implements FeatureFlagFacade {

    private final FeatureFlagService featureFlags;
    private final UserRepository users;
    private final AuditService audit;

    @Override
    public FeatureFlagsResponse getFlags(UUID userId) {
        return new FeatureFlagsResponse(featureFlags.enabledFlags(userId));
    }

    @Override
    @Transactional(readOnly = true)
    public List<FeatureFlagResponse> list() {
        return toResponses(featureFlags.list());
    }

    @Override
    @Transactional
    public FeatureFlagResponse update(
            AdminActor actor,
            FeatureFlagKey key,
            boolean enabled,
            FeatureFlagAudience audience,
            Set<UUID> userIds
    ) {
        // an unknown key is a 404 before anything else is checked
        FeatureFlag flag = featureFlags.get(key);

        // the list is only kept for an audience that uses it
        Set<UUID> wantedUserIds = audience == FeatureFlagAudience.ALL ? Set.of() : new HashSet<>(userIds);
        List<User> wantedUsers = users.findAllById(wantedUserIds);
        if (wantedUsers.size() != wantedUserIds.size()) {
            throw new ApiException(ResponseStatus.BAD_REQUEST, "Some of the user ids are not users");
        }

        // read before the change: the entity is the same object the service changes
        Map<String, Object> oldValues = Map.of(
                "enabled", flag.isEnabled(),
                "audience", flag.getAudience(),
                "userIds", flag.getUserIds().stream().map(UUID::toString).sorted().toList());

        FeatureFlag updated = featureFlags.update(key, enabled, audience, wantedUserIds, actor.id());

        audit.record(
                actor,
                "FEATURE_FLAG_CHANGED",
                "FEATURE_FLAG",
                updated.getId(),
                oldValues,
                Map.of(
                        "enabled", enabled,
                        "audience", audience,
                        "userIds", wantedUserIds.stream().map(UUID::toString).sorted().toList()));

        return toResponses(List.of(updated)).get(0);
    }

    /** The admins who changed the flags and the users of their lists are read in one query. */
    private List<FeatureFlagResponse> toResponses(List<FeatureFlag> found) {
        Set<UUID> userIds = new HashSet<>();
        for (FeatureFlag flag : found) {
            userIds.addAll(flag.getUserIds());
            if (flag.getUpdatedBy() != null) {
                userIds.add(flag.getUpdatedBy());
            }
        }
        Map<UUID, User> usersById = new HashMap<>();
        for (User user : users.findAllById(userIds)) {
            usersById.put(user.getId(), user);
        }

        return found.stream().map(flag -> {
            User admin = usersById.get(flag.getUpdatedBy());
            List<FeatureFlagUserResponse> listed = flag.getUserIds().stream()
                    .map(usersById::get)
                    .filter(user -> user != null)
                    .map(user -> new FeatureFlagUserResponse(
                            user.getId(),
                            user.getEmail(),
                            ((user.getFirstName() == null ? "" : user.getFirstName()) + " "
                                    + (user.getLastName() == null ? "" : user.getLastName())).trim()))
                    .sorted(Comparator.comparing(FeatureFlagUserResponse::email))
                    .toList();
            return new FeatureFlagResponse(
                    FeatureFlagKey.fromText(flag.getKey()).orElseThrow(),
                    flag.isEnabled(),
                    flag.getDescription(),
                    flag.getUpdatedAt(),
                    admin == null ? null : admin.getEmail(),
                    flag.getAudience(),
                    listed);
        }).toList();
    }
}
