import type { AdminUser } from "@/api/admin/models";

export const fullName = (user: AdminUser) =>
  [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;

export const initialsOf = (user: AdminUser) =>
  fullName(user)
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

export const roleLabel = (role: string) => role.replace("ROLE_", "").toLowerCase();

export const dateTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : "Never");
