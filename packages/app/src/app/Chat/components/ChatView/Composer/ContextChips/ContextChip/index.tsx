import type { ReactNode } from "react";
import { XIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";

interface ContextChipProps {
  icon: ReactNode;
  children: ReactNode;
  removeLabel: string;
  onRemove: () => void;
}

/** Something the message is about, which can be taken off. */
export function ContextChip({ icon, children, removeLabel, onRemove }: ContextChipProps) {
  return (
    <div className="flex w-fit max-w-full items-center gap-1 rounded-full bg-glass-strong border border-edge py-1 pr-1 pl-2.5 text-xs">
      {icon}
      {children}
      <Button variant="ghost" size="icon-xs" aria-label={removeLabel} onClick={onRemove}>
        <XIcon aria-hidden />
      </Button>
    </div>
  );
}
