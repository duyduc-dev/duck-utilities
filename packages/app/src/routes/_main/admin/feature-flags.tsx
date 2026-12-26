import { createFileRoute } from "@tanstack/react-router";
import { FeatureFlagsPage } from "@/app/Admin/FeatureFlags";

export const Route = createFileRoute("/_main/admin/feature-flags")({
  component: FeatureFlagsPage,
});
