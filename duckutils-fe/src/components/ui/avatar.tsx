"use client"

import * as React from "react"
import { useRender } from "@base-ui/react/use-render"
import { mergeProps } from "@base-ui/react/merge-props"
import { cn } from "@/lib/utils"

function Avatar({
  className,
  render,
  ...props
}: useRender.ComponentProps<"div"> & React.ComponentProps<"div">) {
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        className: cn(
          "relative flex h-10 w-10 shrink-0 overflow-hidden rounded-full",
          className
        ),
      },
      props
    ),
    render,
    state: { slot: "avatar" },
  })
}

function AvatarImage({
  className,
  render,
  ...props
}: useRender.ComponentProps<"img"> & React.ComponentProps<"img">) {
  return useRender({
    defaultTagName: "img",
    props: mergeProps<"img">(
      {
        className: cn("aspect-square h-full w-full object-cover", className),
        alt: "",
      },
      props
    ),
    render,
    state: { slot: "avatar-image" },
  })
}

function AvatarFallback({
  className,
  render,
  delayMs = 0,
  ...props
}: useRender.ComponentProps<"div"> &
  React.ComponentProps<"div"> & {
    delayMs?: number
  }) {
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        className: cn(
          "flex h-full w-full items-center justify-center rounded-full bg-muted",
          className
        ),
        "data-slot": "avatar-fallback",
        style: {
          animationDelay: `${delayMs}ms`,
        } as React.CSSProperties,
      },
      props
    ),
    render,
    state: { slot: "avatar-fallback", delayMs },
  })
}

export { Avatar, AvatarImage, AvatarFallback }