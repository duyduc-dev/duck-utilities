import type { ReactNode } from "react";

interface SettingRowProps {
  label: string;
  hint: string;
  children: ReactNode;
}

/** One setting: what it is on the left, its control on the right, under it when there is no room. */
export function SettingRow({ label, hint, children }: SettingRowProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4">
      <div className="min-w-48 flex-1">
        <p className="text-sm font-medium">{label}</p>
        <p className="text-muted-foreground">{hint}</p>
      </div>
      <div className="flex max-w-full flex-wrap items-center justify-end gap-2">{children}</div>
    </div>
  );
}
