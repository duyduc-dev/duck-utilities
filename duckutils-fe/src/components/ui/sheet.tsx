"use client"

import * as React from "react"
import { useRender } from "@base-ui/react/use-render"
import { mergeProps } from "@base-ui/react/merge-props"
import { cn } from "@/lib/utils"
import { XIcon } from "@phosphor-icons/react"
import { Portal } from "@base-ui/react/portal"
import { ClickAwayListener } from "@base-ui/react/click-away-listener"
import { FocusScope } from "@base-ui/react/focus-scope"
import { useId } from "react"
import { useControllableState } from "@base-ui/react/use-controllable-state"
import { Transition } from "@base-ui/react/transition"

const SHEET_SIDE = {
  left: "left",
  right: "right",
  top: "top",
  bottom: "bottom",
} as const

type SheetSide = (typeof SHEET_SIDE)[keyof typeof SHEET_SIDE]

function Sheet({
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
    <SheetProvider value={{ open, setOpen }}>
      {children}
    </SheetProvider>
  )
}

type SheetContextValue = {
  open: boolean
  setOpen: (open: boolean) => void
}

const SheetContext = React.createContext<SheetContextValue | null>(null)

function useSheetContext() {
  const context = React.useContext(SheetContext)
  if (!context) {
    throw new Error("Sheet components must be used within Sheet")
  }
  return context
}

function SheetProvider({
  value,
  children,
}: {
  value: SheetContextValue
  children: React.ReactNode
}) {
  return <SheetContext.Provider value={value}>{children}</SheetContext.Provider>
}

function SheetTrigger({
  asChild = false,
  className,
  render,
  ...props
}: useRender.ComponentProps<"button"> &
  React.ComponentProps<"button"> & {
    asChild?: boolean
  }) {
  const { setOpen } = useSheetContext()

  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(
      {
        type: "button",
        className,
        onClick: () => setOpen(true),
      },
      props
    ),
    render,
    asChild,
    state: { slot: "sheet-trigger" },
  })
}

function SheetClose({
  asChild = false,
  className,
  render,
  ...props
}: useRender.ComponentProps<"button"> &
  React.ComponentProps<"button"> & {
    asChild?: boolean
  }) {
  const { setOpen } = useSheetContext()

  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(
      {
        type: "button",
        className,
        onClick: () => setOpen(false),
      },
      props
    ),
    render,
    asChild,
    state: { slot: "sheet-close" },
  })
}

function SheetOverlay({
  className,
  render,
  ...props
}: useRender.ComponentProps<"div"> & React.ComponentProps<"div">) {
  const { open } = useSheetContext()

  if (!open) return null

  return (
    <Portal>
      <div
        data-slot="sheet-overlay"
        className={cn(
          "fixed inset-0 z-50 bg-background/80 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
          className
        )}
        {...props}
      />
    </Portal>
  )
}

const sheetContentVariants = cva(
  "fixed z-50 gap-4 bg-background p-6 shadow-lg transition ease-in-out data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:duration-300 data-[state=open]:duration-500",
  {
    variants: {
      side: {
        left: "left-0 top-0 h-full w-3/4 max-w-sm data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left",
        right: "right-0 top-0 h-full w-3/4 max-w-sm data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right",
        top: "top-0 left-0 right-0 h-3/4 max-h-sm data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top",
        bottom: "bottom-0 left-0 right-0 h-3/4 max-h-sm data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom",
      },
    },
    defaultVariants: {
      side: "right",
    },
  }
)

function SheetContent({
  side = "right",
  className,
  children,
  render,
  ...props
}: useRender.ComponentProps<"div"> &
  React.ComponentProps<"div"> & {
    side?: SheetSide
  }) {
  const { open, setOpen } = useSheetContext()
  const id = useId()

  return (
    <Portal>
      <SheetOverlay />
      <FocusScope>
        <ClickAwayListener onClickAway={() => setOpen(false)}>
          <Transition show={open} asChild>
            <div
              data-slot="sheet-content"
              data-side={side}
              id={id}
              className={cn(sheetContentVariants({ side }), className)}
              {...props}
            >
              {children}
              <SheetClose className="absolute right-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0">
                <XIcon className="h-4 w-4" />
                <span className="sr-only">Close</span>
              </SheetClose>
            </div>
          </Transition>
        </ClickAwayListener>
      </FocusScope>
    </Portal>
  )
}

function SheetHeader({
  className,
  render,
  ...props
}: useRender.ComponentProps<"div"> & React.ComponentProps<"div">) {
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        className: cn("flex flex-col space-y-2 text-center sm:text-left", className),
      },
      props
    ),
    render,
    state: { slot: "sheet-header" },
  })
}

function SheetFooter({
  className,
  render,
  ...props
}: useRender.ComponentProps<"div"> & React.ComponentProps<"div">) {
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        className: cn("flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2", className),
      },
      props
    ),
    render,
    state: { slot: "sheet-footer" },
  })
}

function SheetTitle({
  className,
  render,
  ...props
}: useRender.ComponentProps<"h2"> & React.ComponentProps<"h2">) {
  return useRender({
    defaultTagName: "h2",
    props: mergeProps<"h2">(
      {
        className: cn("text-lg font-semibold text-foreground", className),
      },
      props
    ),
    render,
    state: { slot: "sheet-title" },
  })
}

function SheetDescription({
  className,
  render,
  ...props
}: useRender.ComponentProps<"p"> & React.ComponentProps<"p">) {
  return useRender({
    defaultTagName: "p",
    props: mergeProps<"p">(
      {
        className: cn("text-sm text-muted-foreground", className),
      },
      props
    ),
    render,
    state: { slot: "sheet-description" },
  })
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetOverlay,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}