export const ADMIN_ROLE = "ROLE_ADMIN";
export const ROLES = ["ROLE_USER", ADMIN_ROLE] as const;

/** What the audit log records, with the words shown for it. */
export const AUDIT_ACTIONS: Record<string, string> = {
  USER_ACTIVATED: "Activated a user",
  USER_DEACTIVATED: "Deactivated a user",
  USER_ROLES_CHANGED: "Changed roles",
  IMPERSONATION_START: "Signed in as a user",
  IMPERSONATION_END: "Left a user's account",
  ADMIN_LIST_CONVERSATIONS: "Listed a user's chats",
  ADMIN_VIEW_CONVERSATION: "Read a chat",
};
