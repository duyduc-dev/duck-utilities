import { PlateElement, type PlateElementProps, useFocused, useSelected } from "platejs/react";
import { cn } from "@duckutils/ui-kit/lib/utils";

export function DividerElement(props: PlateElementProps) {
  const selected = useSelected();
  const focused = useFocused();

  return (
    <PlateElement {...props}>
      <div className="py-4" contentEditable={false}>
        <hr
          className={cn(
            "h-0.5 rounded-sm border-none bg-border bg-clip-content",
            selected && focused && "ring-2 ring-ring ring-offset-2",
          )}
        />
      </div>
      {props.children}
    </PlateElement>
  );
}
