import type { ZodError } from "zod";
import { ApiError } from "@/lib/http";
import type { TextKey } from "@/i18n/models";
import type { User } from "@/api/auth/models";
import { z } from "zod";
import type { FieldErrors, UserDisplay } from "@/app/Auth/models";
import { avatarSrc } from "@/utilities/avatar";

export function serverMessageFor(error: unknown): string {
  if (!(error instanceof ApiError)) return "errors:other" satisfies TextKey;
  if (error.code === "401001") return "auth:errors.badCredentials" satisfies TextKey;
  if (error.code === "403001") return "auth:errors.disabled" satisfies TextKey;
  if (error.code.startsWith("409")) return "auth:errors.emailExists" satisfies TextKey;
  return error.message;
}

/** Server message for a rejected Google sign-in. */
export function googleMessageFor(error: unknown): string {
  if (!(error instanceof ApiError)) return "errors:other" satisfies TextKey;
  if (error.code === "403001") return "auth:errors.disabled" satisfies TextKey;
  // a request the server could not read says which field, which means nothing to the user
  if (error.httpStatus === 400) return "auth:errors.googleRefused" satisfies TextKey;
  return error.message;
}

/** The first message for each field. */
export function buildFieldErrors(issues: ZodError["issues"]): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of issues) {
    const name = String(issue.path[0]);
    if (!(name in errors)) errors[name] = issue.message;
  }
  return errors;
}

/** `user` is undefined until GET /auth/me answers; the menu still needs a name (`unknownName`). */
export function displayNameOf(user: User | undefined, unknownName: string): UserDisplay {
  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(" ");
  const name = fullName || user?.email || unknownName;
  const initials = (
    fullName
      ? fullName
          .split(" ")
          .map((part) => part[0])
          .slice(0, 2)
          .join("")
      : name[0]
  ).toUpperCase();
  return { name, email: user?.email ?? "", initials, avatarUrl: avatarSrc(user?.avatarUrl) };
}

const email = z
  .string()
  .trim()
  .min(1, "auth:validation.emailRequired" satisfies TextKey)
  .pipe(z.email("auth:validation.emailInvalid" satisfies TextKey));

const optionalName = z
  .string()
  .trim()
  .max(100, "auth:validation.max100" satisfies TextKey)
  .transform((value) => value || undefined);

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "auth:validation.passwordRequired" satisfies TextKey),
});

export const registerSchema = z.object({
  firstName: optionalName,
  lastName: optionalName,
  email,
  password: z
    .string()
    .min(8, "auth:validation.passwordMin" satisfies TextKey)
    .max(128, "auth:validation.passwordMax" satisfies TextKey),
});

/** Keeps a `?redirect=` value inside this app. */
export function safeRedirect(target: string | undefined): string {
  if (!target || !URL.canParse(target, window.location.origin)) return "/";
  const url = new URL(target, window.location.origin);
  if (url.origin !== window.location.origin) return "/";
  return `${url.pathname}${url.search}${url.hash}`;
}
