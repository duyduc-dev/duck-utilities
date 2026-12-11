import { cn } from "@/lib/utils";

interface DotsProps {
  active: boolean;
}

export function Dots({ active }: DotsProps) {
  return (
    <span aria-hidden className="flex shrink-0 items-center gap-1">
      {[0, 1, 2].map((index) => (
        <span
          key={index}
          className={cn("size-1 rounded-full bg-orange-500", active && "animate-pulse")}
          style={active ? { animationDelay: `${index * 200}ms` } : { opacity: 0.5 }}
        />
      ))}
    </span>
  );
}
