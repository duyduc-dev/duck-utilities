import { ArtifactView } from "@/containers/ArtifactView";

interface ArtifactPageProps {
  id: string;
}

export function ArtifactPage({ id }: ArtifactPageProps) {
  return (
    <div className="flex h-[calc(var(--app-h)-3.5rem)] min-h-0 flex-col">
      <ArtifactView id={id} variant="page" />
    </div>
  );
}
