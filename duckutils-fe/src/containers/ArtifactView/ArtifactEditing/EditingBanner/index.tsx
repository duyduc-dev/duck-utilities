import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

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
        "flex items-center justify-between gap-2 border-b px-4 py-2 text-xs",
        className,
      )}
    >
      <span>{message}</span>
      {children}
    </div>
  );
}
