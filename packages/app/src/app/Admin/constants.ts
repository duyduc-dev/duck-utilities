export const ADMIN_ROLE = "ROLE_ADMIN";
export const ROLES = ["ROLE_USER", ADMIN_ROLE] as const;

/** What the audit log records; the words for each are `admin:actions.<action>`. */
export const AUDIT_ACTIONS = [
  "USER_ACTIVATED",
  "USER_DEACTIVATED",
  "USER_ROLES_CHANGED",
  "IMPERSONATION_START",
  "IMPERSONATION_END",
  "ADMIN_LIST_CONVERSATIONS",
  "ADMIN_VIEW_CONVERSATION",
  "FEATURE_FLAG_CHANGED",
  "CLAUDE_AGENT_CLOSED",
] as const;
