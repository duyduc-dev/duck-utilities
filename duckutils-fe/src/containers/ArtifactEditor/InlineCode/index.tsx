import { PlateLeaf, type PlateLeafProps } from "platejs/react";

export function InlineCodeLeaf(props: PlateLeafProps) {
  return (
    <PlateLeaf
      {...props}
      as="code"
      className="rounded-md bg-muted px-[0.3em] py-[0.2em] font-mono text-[0.85em] whitespace-pre-wrap"
    />
  );
}
