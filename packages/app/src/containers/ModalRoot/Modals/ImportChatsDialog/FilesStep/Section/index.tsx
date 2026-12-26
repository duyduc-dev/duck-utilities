import type { ReactNode } from "react";

/** One outcome of the added files; nothing when it has no rows. */
export function Section({ title, rows }: { title: string; rows: ReactNode[] }) {
  if (!rows.length) return null;
  return (
    <section>
      <h3 className="font-semibold">{title}</h3>
      <ul className="space-y-0.5 break-all">{rows}</ul>
    </section>
  );
}
