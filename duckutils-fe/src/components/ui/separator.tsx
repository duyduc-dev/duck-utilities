import * as React from "react"
import { useRender } from "@base-ui/react/use-render"
import { mergeProps } from "@base-ui/react/merge-props"
import { cn } from "@/lib/utils"

function Separator({
  className,
  orientation = "horizontal",
  decorative = true,
  render,
  ...props
}: useRender.ComponentProps<"div"> &
  React.ComponentProps<"div"> & {
    orientation?: "horizontal" | "vertical"
    decorative?: boolean
  }) {
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        role: decorative ? undefined : "separator",
        "aria-orientation": decorative ? undefined : orientation,
        className: cn(
          "shrink-0 bg-border",
          orientation === "horizontal" ? "h-[1px] w-full" : "h-full w-[1px]",
          className
        ),
      },
      props
    ),
    render,
    state: {
      slot: "separator",
      orientation,
    },
  })
}

export { Separator }