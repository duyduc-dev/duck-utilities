import type { ReactNode } from "react";

interface RibbonGroupProps {
  name: string;
  children: ReactNode;
  /** What the guided tour calls the group. */
  tour?: string;
}

/** A group of commands with its name under it, as in Word; a phone shows the commands alone. */
export function RibbonGroup({ name, children, tour }: RibbonGroupProps) {
  return (
    <div
      role="group"
      data-tour={tour}
      aria-label={name}
      className="flex shrink-0 flex-col items-center justify-between gap-0.5 border-r border-edge px-2 last:border-r-0 max-sm:px-1"
    >
      <div className="flex flex-1 items-center gap-0.5">{children}</div>
      <span aria-hidden className="text-[10px] text-muted-foreground max-sm:hidden">
        {name}
      </span>
    </div>
  );
}
