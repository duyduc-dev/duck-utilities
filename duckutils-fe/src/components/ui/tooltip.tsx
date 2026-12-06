"use client"

import * as React from "react"
import { useRender } from "@base-ui/react/use-render"
import { mergeProps } from "@base-ui/react/merge-props"
import { cn } from "@/lib/utils"
import { Portal } from "@base-ui/react/portal"
import { useId } from "react"
import { useControllableState } from "@base-ui/react/use-controllable-state"
import { Transition } from "@base-ui/react/transition"

type TooltipSide = "top" | "right" | "bottom" | "left"
type TooltipAlign = "start" | "center" | "end"

function Tooltip({
  open: openProp,
  onOpenChange: setOpenProp,
  defaultOpen = false,
  delayDuration = 700,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  defaultOpen?: boolean
  delayDuration?: number
}) {
  const [open, setOpen] = useControllableState({
    prop: openProp,
    onChange: setOpenProp,
    defaultProp: defaultOpen,
  })

  return (
    <TooltipProvider value={{ open, setOpen, delayDuration }}>
      {children}
    </TooltipProvider>
  )
}

type TooltipContextValue = {
  open: boolean
  setOpen: (open: boolean) => void
  delayDuration: number
  triggerId: string
  contentId: string
}

const TooltipContext = React.createContext<TooltipContextValue | null>(null)

function useTooltipContext() {
  const context = React.useContext(TooltipContext)
  if (!context) {
    throw new Error("Tooltip components must be used within Tooltip")
  }
  return context
}

function TooltipProvider({
  value,
  children,
}: {
  value: TooltipContextValue
  children: React.ReactNode
}) {
  return <TooltipContext.Provider value={value}>{children}</TooltipContext.Provider>
}

function TooltipTrigger({
  asChild = false,
  className,
  render,
  ...props
}: useRender.ComponentProps<"button"> &
  React.ComponentProps<"button"> & {
    asChild?: boolean
  }) {
  const { setOpen, delayDuration, triggerId } = useTooltipContext()
  const timeoutRef = React.useRef<ReturnType<typeof setTimeout>>()

  const handleMouseEnter = () => {
    timeoutRef.current = setTimeout(() => setOpen(true), delayDuration)
  }

  const handleMouseLeave = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    setOpen(false)
  }

  const handleFocus = () => {
    timeoutRef.current = setTimeout(() => setOpen(true), delayDuration)
  }

  const handleBlur = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    setOpen(false)
  }

  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(
      {
        id: triggerId,
        "aria-describedby": undefined,
        className,
        onMouseEnter: handleMouseEnter,
        onMouseLeave: handleMouseLeave,
        onFocus: handleFocus,
        onBlur: handleBlur,
      },
      props
    ),
    render,
    asChild,
    state: { slot: "tooltip-trigger" },
  })
}

const tooltipContentVariants = cva(
  "z-50 overflow-hidden text-sm text-popover-foreground data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2",
  {
    variants: {
      side: {
        top: "bottom-0",
        right: "left-0",
        bottom: "top-0",
        left: "right-0",
      },
    },
    defaultVariants: {
      side: "top",
    },
  }
)

function TooltipContent({
  side = "top",
  align = "center",
  sideOffset = 4,
  alignOffset = 0,
  className,
  children,
  render,
  hidden = false,
  ...props
}: useRender.ComponentProps<"div"> &
  React.ComponentProps<"div"> & {
    side?: TooltipSide
    align?: TooltipAlign
    sideOffset?: number
    alignOffset?: number
    hidden?: boolean
  }) {
  const { open, contentId } = useTooltipContext()

  if (!open || hidden) return null

  return (
    <Portal>
      <Transition show={open} asChild>
        <div
          data-slot="tooltip-content"
          data-side={side}
          data-align={align}
          id={contentId}
          role="tooltip"
          className={cn(
            "max-w-[200px] rounded-md bg-popover px-3 py-1.5 text-popover-foreground shadow-md",
            tooltipContentVariants({ side }),
            className
          )}
          style={{
            "--side-offset": `${sideOffset}px`,
            "--align-offset": `${alignOffset}px`,
          } as React.CSSProperties}
          {...props}
        >
          {typeof children === "function" ? children({ open }) : children}
        </div>
      </Transition>
    </Portal>
  )
}

export { Tooltip, TooltipTrigger, TooltipContent }