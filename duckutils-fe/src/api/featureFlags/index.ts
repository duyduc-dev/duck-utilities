import { apiFetch } from "@/lib/http";
import type { AdminFeatureFlag, FeatureFlagChange, FeatureFlags } from "./models";

export const getFeatureFlags = () => apiFetch<FeatureFlags>("/v1/feature-flags");

export const listAdminFeatureFlags = () =>
  apiFetch<AdminFeatureFlag[]>("/v1/admin/feature-flags");

export const setFeatureFlag = ({ key, ...change }: FeatureFlagChange & { key: string }) =>
  apiFetch<AdminFeatureFlag>(`/v1/admin/feature-flags/${encodeURIComponent(key)}`, {
    method: "PUT",
    data: change,
  });
