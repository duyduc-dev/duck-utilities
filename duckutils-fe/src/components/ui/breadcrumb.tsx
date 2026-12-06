"use client"

import * as React from "react"
import { useRender } from "@base-ui/react/use-render"
import { mergeProps } from "@base-ui/react/merge-props"
import { cn } from "@/lib/utils"
import { ChevronRightIcon } from "@phosphor-icons/react"

function Breadcrumb({
  className,
  render,
  ...props
}: useRender.ComponentProps<"nav"> & React.ComponentProps<"nav">) {
  return useRender({
    defaultTagName: "nav",
    props: mergeProps<"nav">(
      {
        className: cn("flex items-center gap-1.5 text-sm", className),
        "aria-label": "Breadcrumb",
      },
      props
    ),
    render,
    state: { slot: "breadcrumb" },
  })
}

function BreadcrumbList({
  className,
  render,
  ...props
}: useRender.ComponentProps<"ol"> & React.ComponentProps<"ol">) {
  return useRender({
    defaultTagName: "ol",
    props: mergeProps<"ol">(
      {
        className: cn("flex items-center gap-1.5", className),
      },
      props
    ),
    render,
    state: { slot: "breadcrumb-list" },
  })
}

function BreadcrumbItem({
  className,
  render,
  ...props
}: useRender.ComponentProps<"li"> & React.ComponentProps<"li">) {
  return useRender({
    defaultTagName: "li",
    props: mergeProps<"li">(
      {
        className: cn("flex items-center gap-1.5", className),
      },
      props
    ),
    render,
    state: { slot: "breadcrumb-item" },
  })
}

function BreadcrumbLink({
  className,
  asChild = false,
  render,
  ...props
}: useRender.ComponentProps<"a"> &
  React.ComponentProps<"a"> & {
    asChild?: boolean
  }) {
  return useRender({
    defaultTagName: "a",
    props: mergeProps<"a">(
      {
        className: cn(
          "transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          className
        ),
      },
      props
    ),
    render,
    state: { slot: "breadcrumb-link" },
    asChild,
  })
}

function BreadcrumbPage({
  className,
  render,
  ...props
}: useRender.ComponentProps<"span"> & React.ComponentProps<"span">) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn("text-foreground font-normal", className),
      },
      props
    ),
    render,
    state: { slot: "breadcrumb-page" },
  })
}

function BreadcrumbSeparator({
  className,
  render,
  ...props
}: useRender.ComponentProps<"li"> & React.ComponentProps<"li">) {
  return useRender({
    defaultTagName: "li",
    props: mergeProps<"li">(
      {
        className: cn("flex h-4 w-4 items-center justify-center text-muted-foreground", className),
      },
      props
    ),
    render: <ChevronRightIcon />,
    state: { slot: "breadcrumb-separator" },
  })
}

export {
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
}