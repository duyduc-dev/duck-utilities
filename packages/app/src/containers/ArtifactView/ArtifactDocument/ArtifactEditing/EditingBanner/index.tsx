import type { ReactNode } from "react";
import { cn } from "@duckutils/ui-kit/lib/utils";

interface EditingBannerProps {
  message: string;
  className?: string;
  /** What can be done about it. */
  children: ReactNode;
}

export function EditingBanner({ message, className, children }: EditingBannerProps) {
  return (
    <div
      role="alert"
      className={cn(
        "mx-3 mt-2 flex items-center justify-between gap-2 rounded-2xl border border-edge px-4 py-2 text-xs",
        className,
      )}
    >
      <span>{message}</span>
      {children}
    </div>
  );
}
