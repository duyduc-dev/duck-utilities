import { apiFetch } from "@/lib/http";
import type { Usage } from "./models";

export const getUsage = (timeZone: string) =>
  apiFetch<Usage>("/v1/usage", { params: { timeZone } });
