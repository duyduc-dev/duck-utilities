package com.duckutils.core.facade;

import com.duckutils.agent.dto.ConversationResponse;
import com.duckutils.agent.dto.ConversationSummaryResponse;
import com.duckutils.common.dto.response.PageResponseDto;
import com.duckutils.core.dto.admin.AdminActor;
import com.duckutils.core.dto.admin.AdminUserDetailResponse;
import com.duckutils.core.dto.admin.AdminUserResponse;
import com.duckutils.core.dto.admin.AuditLogFilter;
import com.duckutils.core.dto.admin.AuditLogResponse;
import com.duckutils.core.dto.admin.ImpersonationResponse;
import com.duckutils.core.dto.admin.UserFilter;
import org.springframework.data.domain.Pageable;

import java.util.List;
import java.util.Set;
import java.util.UUID;

/** What an admin can do. Every change, and every read of a user's content, is written to the audit log. */
public interface AdminFacade {

    PageResponseDto<AdminUserResponse> listUsers(UserFilter filter, Pageable pageable);

    AdminUserDetailResponse getUser(UUID id);

    AdminUserResponse setActive(AdminActor actor, UUID id, boolean active);

    AdminUserResponse setRoles(AdminActor actor, UUID id, Set<String> roles);

    List<ConversationSummaryResponse> listConversations(AdminActor actor, UUID userId);

    ConversationResponse getConversation(AdminActor actor, UUID conversationId);

    ImpersonationResponse impersonate(AdminActor actor, UUID userId);

    /** Records that the admin who holds this access token left the user's account. */
    void endImpersonation(String accessToken, String ipAddress, String userAgent);

    PageResponseDto<AuditLogResponse> listAuditLogs(AuditLogFilter filter, Pageable pageable);
}
