import { PlateElement, type PlateElementProps } from "platejs/react";
import { cn } from "@/lib/utils";

type HeadingLevel = "h1" | "h2" | "h3";

const headingClasses: Record<HeadingLevel, string> = {
  h1: "mt-[1.4em] pb-1 text-base font-bold",
  h2: "mt-[1.2em] pb-px text-[15px] font-semibold tracking-tight",
  h3: "mt-[1em] pb-px text-sm font-semibold tracking-tight",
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
