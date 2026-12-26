import { NodeApi } from "platejs";
import { PlateElement, type PlateElementProps } from "platejs/react";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { captionClass } from "@/utilities/caption";

export function ParagraphElement(props: PlateElementProps) {
  // a list item is a paragraph too, and takes neither the indent nor the caption look
  const listed = Boolean(props.element.listStyleType);
  const caption = listed ? "" : captionClass(NodeApi.string(props.element));

  return (
    <PlateElement
      {...props}
      className={cn("m-0 px-0 py-1", !listed && "document-paragraph", caption)}
    />
  );
}
