import { createFileRoute } from "@tanstack/react-router";
import { PrivacyPage } from "@/app/Privacy";

export const Route = createFileRoute("/privacy")({
  component: PrivacyPage,
});
