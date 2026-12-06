"use client"

import * as React from "react"
import { useRender } from "@base-ui/react/use-render"
import { mergeProps } from "@base-ui/react/merge-props"
import { cn } from "@/lib/utils"
import { useId } from "react"
import { useControllableState } from "@base-ui/react/use-controllable-state"
import { Transition } from "@base-ui/react/transition"

function Collapsible({
  open: openProp,
  onOpenChange: setOpenProp,
  defaultOpen = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useControllableState({
    prop: openProp,
    onChange: setOpenProp,
    defaultProp: defaultOpen,
  })

  return (
    <CollapsibleProvider value={{ open, setOpen }}>
      {children}
    </CollapsibleProvider>
  )
}

type CollapsibleContextValue = {
  open: boolean
  setOpen: (open: boolean) => void
}

const CollapsibleContext = React.createContext<CollapsibleContextValue | null>(null)

function useCollapsibleContext() {
  const context = React.useContext(CollapsibleContext)
  if (!context) {
    throw new Error("Collapsible components must be used within Collapsible")
  }
  return context
}

function CollapsibleProvider({
  value,
  children,
}: {
  value: CollapsibleContextValue
  children: React.ReactNode
}) {
  return <CollapsibleContext.Provider value={value}>{children}</CollapsibleContext.Provider>
}

function CollapsibleTrigger({
  asChild = false,
  className,
  render,
  ...props
}: useRender.ComponentProps<"button"> &
  React.ComponentProps<"button"> & {
    asChild?: boolean
  }) {
  const { open, setOpen } = useCollapsibleContext()

  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(
      {
        type: "button",
        "aria-expanded": open,
        className,
        onClick: () => setOpen(!open),
      },
      props
    ),
    render,
    asChild,
    state: { slot: "collapsible-trigger", open },
  })
}

function CollapsibleContent({
  className,
  render,
  children,
  ...props
}: useRender.ComponentProps<"div"> & React.ComponentProps<"div">) {
  const { open } = useCollapsibleContext()

  return (
    <Transition show={open} asChild>
      <div
        data-slot="collapsible-content"
        className={cn(
          "overflow-hidden data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-up-2 data-[state=open]:slide-down-2",
          className
        )}
        {...props}
      >
        {typeof children === "function" ? children({ open }) : children}
      </div>
    </Transition>
  )
}

export { Collapsible, CollapsibleTrigger, CollapsibleContent }