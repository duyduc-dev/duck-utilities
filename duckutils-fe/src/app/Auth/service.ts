import type { ZodError } from "zod";
import { ApiError } from "@/lib/http";
import type { User } from "@/api/auth/models";
import { z } from "zod";
import type { FieldErrors, UserDisplay } from "@/app/Auth/models";

export function serverMessageFor(error: unknown): string {
  if (!(error instanceof ApiError)) return "Something went wrong. Try again.";
  if (error.code === "401001") return "Email or password is not correct.";
  if (error.code === "403001") return "This account is disabled.";
  if (error.code.startsWith("409")) return "An account with this email already exists.";
  return error.message;
}

/** Server message for a rejected Google sign-in. */
export function googleMessageFor(error: unknown): string {
  if (!(error instanceof ApiError)) return "Something went wrong. Try again.";
  if (error.code === "403001") return "This account is disabled.";
  // a request the server could not read says which field, which means nothing to the user
  if (error.httpStatus === 400) return "Google sign-in did not work. Sign in with email instead.";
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

/** `user` is undefined until GET /auth/me answers; the menu still needs a name. */
export function displayNameOf(user: User | undefined): UserDisplay {
  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(" ");
  const name = fullName || user?.email || "Account";
  const initials = (
    fullName
      ? fullName
          .split(" ")
          .map((part) => part[0])
          .slice(0, 2)
          .join("")
      : name[0]
  ).toUpperCase();
  return { name, email: user?.email ?? "", initials, avatarUrl: user?.avatarUrl || undefined };
}

const email = z
  .string()
  .trim()
  .min(1, "Enter your email")
  .pipe(z.email("Enter a valid email address"));

const optionalName = z
  .string()
  .trim()
  .max(100, "At most 100 characters")
  .transform((value) => value || undefined);

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password"),
});

export const registerSchema = z.object({
  firstName: optionalName,
  lastName: optionalName,
  email,
  password: z.string().min(8, "Use at least 8 characters").max(128, "At most 128 characters"),
});

/** Keeps a `?redirect=` value inside this app. */
export function safeRedirect(target: string | undefined): string {
  if (!target || !URL.canParse(target, window.location.origin)) return "/";
  const url = new URL(target, window.location.origin);
  if (url.origin !== window.location.origin) return "/";
  return `${url.pathname}${url.search}${url.hash}`;
}
