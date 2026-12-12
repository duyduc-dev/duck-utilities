import { apiFetch, request } from "@/lib/http";
import { useAuthStore } from "@/hooks/useAuthStore";
import type { Chat, ChatSummary } from "@/api/chat/models";
import { normalizeMessage } from "@/utilities/chat";
import type {
  AdminUser,
  AdminUserDetail,
  AuditFilter,
  AuditLog,
  Impersonation,
  Page,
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

export const listUserChats = (id: string) => apiFetch<ChatSummary[]>(`${userPath(id)}/conversations`);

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
    name: [session.user.firstName, session.user.lastName].filter(Boolean).join(" ") || session.user.email,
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
