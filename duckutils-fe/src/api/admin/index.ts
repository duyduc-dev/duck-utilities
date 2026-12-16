import { apiFetch, request } from "@/lib/http";
import { useAuthStore } from "@/hooks/useAuthStore";
import type { Chat, ChatSummary } from "@/api/chat/models";
import { normalizeMessage } from "@/utilities/chat";
import type {
  AdminUser,
  AdminUserDetail,
  AuditFilter,
  AuditLog,
  ClaudeAgents,
  Impersonation,
  NewResets,
  Page,
  ServerHealth,
  TokenLimits,
  UsageUserFilter,
  UsageUserPage,
  UserFilter,
} from "./models";

const userPath = (id: string) => `/v1/admin/users/${encodeURIComponent(id)}`;

export const listUsers = ({ query, active, role, page }: UserFilter) =>
  apiFetch<Page<AdminUser>>("/v1/admin/users", {
    params: {
      query: query || undefined,
      active: active || undefined,
      role: role || undefined,
      page,
    },
  });

export const getUser = (id: string) => apiFetch<AdminUserDetail>(userPath(id));

export const setUserActive = ({ id, active }: { id: string; active: boolean }) =>
  apiFetch<AdminUser>(`${userPath(id)}/active`, { method: "PATCH", data: { active } });

export const setUserRoles = ({ id, roles }: { id: string; roles: string[] }) =>
  apiFetch<AdminUser>(`${userPath(id)}/roles`, { method: "PUT", data: { roles } });

export const listUserChats = (id: string) =>
  apiFetch<ChatSummary[]>(`${userPath(id)}/conversations`);

export const getUserChat = async (id: string): Promise<Chat> => {
  const chat = await apiFetch<Chat>(`/v1/admin/conversations/${encodeURIComponent(id)}`);
  return { ...chat, messages: chat.messages.map(normalizeMessage) };
};

export const listAuditLogs = ({ action, entityId, page }: AuditFilter) =>
  apiFetch<Page<AuditLog>>("/v1/admin/audit-logs", {
    params: { action: action || undefined, entityId: entityId || undefined, page },
  });

/** Signs in as the user: this tab then acts as them, until it leaves. The page reloads to start clean. */
export async function impersonate(id: string): Promise<void> {
  const session = await apiFetch<Impersonation>(`${userPath(id)}/impersonate`, { method: "POST" });
  useAuthStore.getState().startImpersonation(session.accessToken, {
    email: session.user.email,
    name:
      [session.user.firstName, session.user.lastName].filter(Boolean).join(" ") ||
      session.user.email,
  });
  window.location.assign("/");
}

/** Goes back to the admin's own session. */
export async function leaveImpersonation(): Promise<void> {
  const accessToken = useAuthStore.getState().tokens?.accessToken;
  if (accessToken) {
    // best effort: it only writes the audit log, so a failure must not keep the admin in the account
    await request("/auth/impersonation/end", {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
    }).catch(() => {});
  }
  useAuthStore.getState().endImpersonation();
  window.location.assign("/admin/users");
}

export const USAGE_PAGE_SIZE = 20;

const usageUserPath = (id: string) => `/v1/admin/usage/users/${encodeURIComponent(id)}`;

export const getUsageSettings = () => apiFetch<TokenLimits>("/v1/admin/usage/settings");

export const setUsageSettings = (data: TokenLimits) =>
  apiFetch<TokenLimits>("/v1/admin/usage/settings", { method: "PUT", data });

export const listUsageUsers = ({ search, page }: UsageUserFilter) =>
  apiFetch<UsageUserPage>("/v1/admin/usage/users", {
    params: { search: search || undefined, page, size: USAGE_PAGE_SIZE },
  });

export const setUserLimits = ({ id, limits }: { id: string; limits: TokenLimits }) =>
  apiFetch<void>(`${usageUserPath(id)}/limits`, { method: "PUT", data: limits });

export const removeUserLimits = (id: string) =>
  apiFetch<void>(`${usageUserPath(id)}/limits`, { method: "DELETE" });

export const giveResets = ({ id, resets }: { id: string; resets: NewResets }) =>
  apiFetch<void>(`${usageUserPath(id)}/resets`, { method: "POST", data: resets });

export const removeReset = (id: string) =>
  apiFetch<void>(`/v1/admin/usage/resets/${encodeURIComponent(id)}`, { method: "DELETE" });

export const getServerHealth = () => apiFetch<ServerHealth>("/v1/admin/server-health");

export const listClaudeAgents = () => apiFetch<ClaudeAgents>("/v1/admin/claude-agents");

export const stopClaudeAgent = (name: string) =>
  apiFetch<void>(`/v1/admin/claude-agents/${encodeURIComponent(name)}`, { method: "DELETE" });
