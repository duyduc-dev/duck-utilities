import type { ArtifactSummary } from "@/api/artifacts/models";
import { ArtifactOption } from "./ArtifactOption";

interface ArtifactSectionProps {
  label: string;
  items: ArtifactSummary[];
  onPick: (id: string) => void;
  className?: string;
}

/** A titled list of documents; nothing when there is none. */
export function ArtifactSection({ label, items, onPick, className }: ArtifactSectionProps) {
  if (items.length === 0) return null;

  return (
    <section aria-label={label} className={className}>
      <h3 className="px-2 pb-1 text-xs font-medium text-muted-foreground">{label}</h3>
      <ul>
        {items.map((item) => (
          <ArtifactOption key={item.id} artifact={item} onPick={onPick} />
        ))}
      </ul>
    </section>
  );
}
