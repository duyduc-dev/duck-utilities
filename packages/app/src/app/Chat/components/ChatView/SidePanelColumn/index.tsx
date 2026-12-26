import type { ReactNode } from "react";
import { Panel, Separator } from "react-resizable-panels";

interface SidePanelColumnProps {
  /** Width at first, in percent of the page. */
  size: number;
  children: ReactNode;
}

/** The panel beside the chat on a wide screen: a floating card with a handle to resize it. */
export function SidePanelColumn({ size, children }: SidePanelColumnProps) {
  return (
    <>
      <Separator className="mx-1 my-3 w-1 rounded-full bg-transparent transition-colors hover:bg-edge data-[separator=active]:bg-ink/30" />
      <Panel
        id="side"
        defaultSize={`${size}%`}
        minSize="25%"
        maxSize="70%"
        style={{ overflow: "hidden" }}
      >
        <div className="flex h-full min-h-0 flex-col py-3 pr-3">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border border-edge bg-card shadow-[var(--glass-shadow)]">
            {children}
          </div>
        </div>
      </Panel>
    </>
  );
}
