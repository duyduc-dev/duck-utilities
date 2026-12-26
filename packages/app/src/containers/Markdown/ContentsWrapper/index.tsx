import type { ComponentProps } from "react";

/** Groups blocks without a box of its own, so the text lays out as if it were not there. */
export function ContentsWrapper({ children }: ComponentProps<"div">) {
  return <div className="contents">{children}</div>;
}
