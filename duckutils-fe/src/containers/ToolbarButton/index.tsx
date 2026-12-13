import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/Button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/Tooltip";
import { cn } from "@/lib/utils";

interface ToolbarButtonProps extends Omit<ComponentProps<typeof Button>, "children"> {
  label: string;
  pressed?: boolean;
  children: ReactNode;
}

export function ToolbarButton({
  label,
  pressed,
  className,
  children,
  ...props
}: ToolbarButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            aria-pressed={pressed}
            className={cn(pressed && "bg-accent text-accent-foreground", className)}
            {...props}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
