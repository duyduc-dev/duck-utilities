import { Logo } from "@/components/Logo";
import { cn } from "@/lib/utils";

// the hips, in the units of the drawing: each leg swings around its own
const HIPS = [
  { x: 27, delay: "[animation-delay:-0.35s]" },
  { x: 37, delay: "" },
];
const HIP_Y = 44;

interface DuckWalkerProps {
  walking: boolean;
  className?: string;
}

/**
 * The logo tile of the sidebar, its duck on two legs: the sign that the AI is working. Only the step being
 * waited for has a walking one.
 */
export function DuckWalker({ walking, className }: DuckWalkerProps) {
  return (
    // the negative margin keeps the line as high as its text
    <svg
      viewBox="2 5 63 63"
      aria-hidden
      className={cn(
        "-my-0.5 size-5 shrink-0 rounded-sm bg-sidebar-primary text-sidebar-primary-foreground",
        className,
      )}
    >
      {HIPS.map(({ x, delay }) => (
        <path
          key={x}
          d={`M${x} ${HIP_Y}v13h6`}
          fill="none"
          strokeWidth={5}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={cn("stroke-current", walking && "motion-safe:animate-duck-step", delay)}
          style={{ transformOrigin: `${x}px ${HIP_Y}px` }}
        />
      ))}
      <g
        className={cn("origin-[33px_46px]", walking && "motion-safe:animate-duck-waddle")}
      >
        <Logo width={64} height={64} />
      </g>
    </svg>
  );
}
