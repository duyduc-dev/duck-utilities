import { createFileRoute } from "@tanstack/react-router";
import { ArtifactPage } from "@/app/Artifact";

export const Route = createFileRoute("/_main/artifacts/$id")({
  component: ArtifactRoute,
});

function ArtifactRoute() {
  const { id } = Route.useParams();

  return <ArtifactPage id={id} />;
}
