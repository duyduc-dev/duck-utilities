import type { ResetScope, UsageReset } from "@/api/usage/models";

export interface AdminUser {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  active: boolean;
  emailVerified: boolean;
  googleLinked: boolean;
  roles: string[];
  lastLoginAt: string | null;
  createdAt: string;
  /** Has the app open now; in the user list and detail only, and not sent by older servers. */
  online?: boolean;
}

interface UserActivity {
  conversations: number;
  pdfTranslations: number;
  pdfToWordJobs: number;
}

export interface AdminUserDetail {
  user: AdminUser;
  activity: UserActivity;
}

/** A page of the server's list; `currentPage` starts at 0. */
export interface Page<T> {
  content: T[];
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
}

export interface UserFilter {
  query: string;
  active: "" | "true" | "false";
  role: string;
  page: number;
}

export interface AuditLog {
  id: string;
  actorId: string | null;
  actorEmail: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface AuditFilter {
  action: string;
  entityId: string;
  page: number;
}

/** A short access token of the user the admin signs in as; it has no refresh token. */
export interface Impersonation {
  accessToken: string;
  expiresIn: number;
  user: AdminUser;
}

/** Token limits; null is unlimited. */
export interface TokenLimits {
  sessionTokenLimit: number | null;
  weeklyTokenLimit: number | null;
}

export interface UsageUser {
  userId: string;
  email: string;
  name: string | null;
  sessionUsed: number;
  weekUsed: number;
  /** The limits in force for the user, their own or the default ones. */
  sessionLimit: number | null;
  weekLimit: number | null;
  hasOverride: boolean;
  resets: UsageReset[];
}

export interface UsageUserFilter {
  search: string;
  page: number;
}

export interface UsageUserPage {
  items: UsageUser[];
  total: number;
}

export interface ServerContainer {
  name: string;
  /** What Docker calls it, such as "running" or "exited". */
  state: string;
  memoryBytes: number;
  /** 0 when the container has no limit. */
  memoryLimitBytes: number;
  cpuPercent: number;
}

export interface ServerHealth {
  memory: {
    totalBytes: number;
    availableBytes: number;
    swapTotalBytes: number;
    swapUsedBytes: number;
  };
  cpus: number;
  disk: { totalBytes: number; usedBytes: number };
  containers: ServerContainer[];
}

export interface ClaudeAgent {
  name: string;
  conversationId: string | null;
  state: string;
  busy: boolean;
  model: string | null;
  idleSeconds: number;
}

export interface ClaudeAgents {
  enabled: boolean;
  maxAgents: number;
  idleMinutes: number;
  agents: ClaudeAgent[];
}

export interface NewResets {
  scope: ResetScope;
  expiresAt: string;
  count: number;
}
