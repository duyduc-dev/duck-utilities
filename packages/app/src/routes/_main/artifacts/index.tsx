import { createFileRoute } from "@tanstack/react-router";
import { ArtifactsPage } from "@/app/Artifacts";

export const Route = createFileRoute("/_main/artifacts/")({
  component: ArtifactsPage,
});
