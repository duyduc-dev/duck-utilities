import { formatDate } from "@/utilities/date";
import type { AdminUser } from "@/api/admin/models";
import type { Translate } from "@/i18n/models";
import { AUDIT_ACTIONS } from "@/app/Admin/constants";

export const fullName = (user: AdminUser) =>
  [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;

export const initialsOf = (user: AdminUser) =>
  fullName(user)
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

/** The two roles there are have names; another is shown as the server calls it. */
export function roleLabel(role: string, t: Translate) {
  if (role === "ROLE_USER") return t("admin:role.user");
  if (role === "ROLE_ADMIN") return t("admin:role.admin");
  return role.replace("ROLE_", "").toLowerCase();
}

export function actionLabel(action: string, t: Translate) {
  const known = AUDIT_ACTIONS.find((item) => item === action);
  return known ? t(`admin:actions.${known}`) : action;
}

export const dateTime = (iso: string | null, t: Translate, language: string) =>
  iso ? formatDate(iso, "numericTime", language) : t("admin:never");
