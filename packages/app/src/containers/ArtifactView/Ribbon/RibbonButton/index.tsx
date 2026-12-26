import type { ReactNode } from "react";
import { ToolbarButton } from "@/containers/ToolbarButton";

interface RibbonButtonProps {
  label: string;
  /** Set for a command that is on or off. */
  pressed?: boolean;
  /** Without it the button is disabled. */
  onClick?: () => void;
  children: ReactNode;
}

/** A command of the ribbon. Pressing it leaves the selection in the document where it is. */
export function RibbonButton({ label, pressed, onClick, children }: RibbonButtonProps) {
  return (
    <ToolbarButton
      label={label}
      pressed={pressed}
      disabled={!onClick}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </ToolbarButton>
  );
}
