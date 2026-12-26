import type { ComponentProps, ReactNode } from "react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@duckutils/ui-kit/components/Tooltip";
import { cn } from "@duckutils/ui-kit/lib/utils";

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
