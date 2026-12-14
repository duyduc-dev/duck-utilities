package com.duckutils.core.facade;

import com.duckutils.agent.dto.GrantResetsRequest;
import com.duckutils.agent.dto.TokenLimits;
import com.duckutils.core.dto.admin.AdminActor;
import com.duckutils.core.dto.admin.AdminUsagePage;
import org.springframework.data.domain.Pageable;

import java.util.UUID;

/** The token limits as admins manage them; every change is written to the audit log. */
public interface AdminUsageFacade {

    TokenLimits defaults();

    TokenLimits saveDefaults(AdminActor actor, TokenLimits limits);

    /** {@code search} matches the email and the name. */
    AdminUsagePage users(String search, Pageable pageable);

    void setOverride(AdminActor actor, UUID userId, TokenLimits limits);

    void removeOverride(AdminActor actor, UUID userId);

    void grantResets(AdminActor actor, UUID userId, GrantResetsRequest request);

    void deleteReset(AdminActor actor, UUID resetId);
}
