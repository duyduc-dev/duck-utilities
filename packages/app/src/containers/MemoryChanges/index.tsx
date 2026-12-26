import type { MemoryChange } from "@/api/memory/models";
import { MemoryLine } from "./MemoryLine";

interface MemoryChangesProps {
  /** Tells apart the changes that have no suggestion of their own. */
  scope: string;
  changes: MemoryChange[];
}

/** Under the reply, so that nothing is remembered without the user seeing it. */
export function MemoryChanges({ scope, changes }: MemoryChangesProps) {
  return (
    <ul className="flex flex-col gap-1 text-muted-foreground">
      {changes.map((change, index) => (
        <MemoryLine
          key={change.suggestionId ?? index}
          // without a suggestion the list only grows, so the place of a change is its identity
          changeKey={change.suggestionId ?? `${scope}:${index}`}
          change={change}
        />
      ))}
    </ul>
  );
}
