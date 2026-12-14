import { apiFetch } from "@/lib/http";
import type { Usage, UsageLimits } from "./models";

export const getUsage = (timeZone: string) =>
  apiFetch<Usage>("/v1/usage", { params: { timeZone } });

export const getUsageLimits = () => apiFetch<UsageLimits>("/v1/usage/limits");

export const applyReset = (id: string) =>
  apiFetch<UsageLimits>(`/v1/usage/resets/${encodeURIComponent(id)}/use`, { method: "POST" });
