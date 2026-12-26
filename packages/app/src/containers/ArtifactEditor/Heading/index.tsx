import { PlateElement, type PlateElementProps } from "platejs/react";
import { cn } from "@duckutils/ui-kit/lib/utils";

type HeadingLevel = "h1" | "h2" | "h3" | "h4";

const headingClasses: Record<HeadingLevel, string> = {
  h1: "mt-[1.4em] pb-1 text-base font-bold",
  h2: "mt-[1.2em] pb-px text-[15px] font-semibold tracking-tight",
  h3: "mt-[1em] pb-px text-sm font-semibold tracking-tight",
  h4: "mt-[1em] pb-px text-[13px] font-semibold",
};

function Heading({ level, ...props }: PlateElementProps & { level: HeadingLevel }) {
  return (
    <PlateElement as={level} className={cn("relative mb-1", headingClasses[level])} {...props} />
  );
}

export function H1Element(props: PlateElementProps) {
  return <Heading level="h1" {...props} />;
}

export function H2Element(props: PlateElementProps) {
  return <Heading level="h2" {...props} />;
}

export function H3Element(props: PlateElementProps) {
  return <Heading level="h3" {...props} />;
}

export function H4Element(props: PlateElementProps) {
  return <Heading level="h4" {...props} />;
}
