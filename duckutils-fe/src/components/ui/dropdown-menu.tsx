"use client"

import * as React from "react"
import { useRender } from "@base-ui/react/use-render"
import { mergeProps } from "@base-ui/react/merge-props"
import { cn } from "@/lib/utils"
import { ChevronRightIcon, CheckIcon } from "@phosphor-icons/react"
import { Portal } from "@base-ui/react/portal"
import { ClickAwayListener } from "@base-ui/react/click-away-listener"
import { FocusScope } from "@base-ui/react/focus-scope"
import { useId } from "react"
import { useControllableState } from "@base-ui/react/use-controllable-state"
import { Transition } from "@base-ui/react/transition"

type DropdownMenuSide = "top" | "right" | "bottom" | "left"
type DropdownMenuAlign = "start" | "center" | "end"

function DropdownMenu({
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
    <DropdownMenuProvider value={{ open, setOpen }}>
      {children}
    </DropdownMenuProvider>
  )
}

type DropdownMenuContextValue = {
  open: boolean
  setOpen: (open: boolean) => void
  triggerId: string
  contentId: string
}

const DropdownMenuContext = React.createContext<DropdownMenuContextValue | null>(null)

function useDropdownMenuContext() {
  const context = React.useContext(DropdownMenuContext)
  if (!context) {
    throw new Error("DropdownMenu components must be used within DropdownMenu")
  }
  return context
}

function DropdownMenuProvider({
  value,
  children,
}: {
  value: DropdownMenuContextValue
  children: React.ReactNode
}) {
  return <DropdownMenuContext.Provider value={value}>{children}</DropdownMenuProvider>
}

function DropdownMenuTrigger({
  asChild = false,
  className,
  render,
  ...props
}: useRender.ComponentProps<"button"> &
  React.ComponentProps<"button"> & {
    asChild?: boolean
  }) {
  const { setOpen, open, triggerId } = useDropdownMenuContext()

  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(
      {
        type: "button",
        id: triggerId,
        "aria-haspopup": "menu",
        "aria-expanded": open,
        "aria-controls": open ? undefined : triggerId,
        className,
        onClick: () => setOpen(!open),
      },
      props
    ),
    render,
    asChild,
    state: { slot: "dropdown-menu-trigger", open },
  })
}

const dropdownMenuContentVariants = cva(
  "z-50 min-w-[8rem] overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-md data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2",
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
      side: "bottom",
    },
  }
)

function DropdownMenuContent({
  side = "bottom",
  align = "center",
  sideOffset = 4,
  alignOffset = 0,
  className,
  children,
  render,
  ...props
}: useRender.ComponentProps<"div"> &
  React.ComponentProps<"div"> & {
    side?: DropdownMenuSide
    align?: DropdownMenuAlign
    sideOffset?: number
    alignOffset?: number
  }) {
  const { open, setOpen, triggerId, contentId } = useDropdownMenuContext()

  if (!open) return null

  return (
    <Portal>
      <FocusScope>
        <ClickAwayListener onClickAway={() => setOpen(false)}>
          <Transition show={open} asChild>
            <div
              data-slot="dropdown-menu-content"
              data-side={side}
              data-align={align}
              id={contentId}
              role="menu"
              "aria-labelledby": triggerId
              tabIndex={-1}
              className={cn(dropdownMenuContentVariants({ side }), className)}
              style={{
                "--side-offset": `${sideOffset}px`,
                "--align-offset": `${alignOffset}px`,
              } as React.CSSProperties}
              {...props}
            >
              {children}
            </div>
          </Transition>
        </ClickAwayListener>
      </FocusScope>
    </Portal>
  )
}

function DropdownMenuGroup({
  className,
  render,
  ...props
}: useRender.ComponentProps<"div"> & React.ComponentProps<"div">) {
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        className: cn("flex flex-col gap-1 p-1", className),
      },
      props
    ),
    render,
    state: { slot: "dropdown-menu-group" },
  })
}

function DropdownMenuLabel({
  className,
  render,
  ...props
}: useRender.ComponentProps<"div"> & React.ComponentProps<"div">) {
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        className: cn("px-2 py-1.5 text-sm font-semibold text-muted-foreground", className),
      },
      props
    ),
    render,
    state: { slot: "dropdown-menu-label" },
  })
}

function DropdownMenuSeparator({
  className,
  render,
  ...props
}: useRender.ComponentProps<"hr"> & React.ComponentProps<"hr">) {
  return useRender({
    defaultTagName: "hr",
    props: mergeProps<"hr">(
      {
        className: cn("h-px my-1 bg-border border-0", className),
      },
      props
    ),
    render,
    state: { slot: "dropdown-menu-separator" },
  })
}

function DropdownMenuShortcut({
  className,
  render,
  ...props
}: useRender.ComponentProps<"span"> & React.ComponentProps<"span">) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn("ml-auto text-xs tracking-widest opacity-60", className),
      },
      props
    ),
    render,
    state: { slot: "dropdown-menu-shortcut" },
  })
}

const dropdownMenuItemVariants = cva(
  "relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none transition-colors focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
  {
    variants: {
      inset: {
        true: "pl-8",
      },
    },
    defaultVariants: {
      inset: false,
    },
  }
)

function DropdownMenuItem({
  inset = false,
  disabled = false,
  className,
  render,
  onSelect,
  ...props
}: useRender.ComponentProps<"div"> &
  React.ComponentProps<"div"> & {
    inset?: boolean
    disabled?: boolean
    onSelect?: () => void
  }) {
  const { setOpen } = useDropdownMenuContext()

  const handleClick = () => {
    if (disabled) return
    onSelect?.()
    setOpen(false)
  }

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        role: "menuitem",
        tabIndex: disabled ? -1 : 0,
        "aria-disabled": disabled,
        className: cn(dropdownMenuItemVariants({ inset }), className),
        onClick: handleClick,
        onKeyDown: (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault()
            handleClick()
          }
        },
      },
      props
    ),
    render,
    state: { slot: "dropdown-menu-item", disabled, inset },
  })
}

function DropdownMenuCheckboxItem({
  checked = false,
  inset = true,
  disabled = false,
  className,
  render,
  onSelect,
  ...props
}: useRender.ComponentProps<"div"> &
  React.ComponentProps<"div"> & {
    checked?: boolean
    inset?: boolean
    disabled?: boolean
    onSelect?: (checked: boolean) => void
  }) {
  const { setOpen } = useDropdownMenuContext()

  const handleClick = () => {
    if (disabled) return
    const newChecked = !checked
    onSelect?.(newChecked)
    setOpen(false)
  }

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        role: "menuitemcheckbox",
        "aria-checked": checked,
        tabIndex: disabled ? -1 : 0,
        "aria-disabled": disabled,
        className: cn(dropdownMenuItemVariants({ inset }), className),
        onClick: handleClick,
        onKeyDown: (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault()
            handleClick()
          }
        },
      },
      props
    ),
    render: (
      <>
        <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
          {checked && <CheckIcon className="h-4 w-4" />}
        </span>
        {typeof render === "function" ? render({ checked }) : render}
      </>
    ),
    state: { slot: "dropdown-menu-checkbox-item", checked, disabled, inset },
  })
}

function DropdownMenuRadioGroup({
  value,
  onValueChange,
  className,
  render,
  ...props
}: useRender.ComponentProps<"div"> &
  React.ComponentProps<"div"> & {
    value: string
    onValueChange: (value: string) => void
  }) {
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        className: cn("flex flex-col gap-1 p-1", className),
      },
      props
    ),
    render: (state) => (
      <>
        {React.Children.map(render, (child) => {
          if (React.isValidElement(child)) {
            return React.cloneElement(child, { value, onValueChange })
          }
          return child
        })}
      </>
    ),
    state: { slot: "dropdown-menu-radio-group" },
  })
}

function DropdownMenuRadioItem({
  value,
  inset = true,
  disabled = false,
  className,
  render,
  ...props
}: useRender.ComponentProps<"div"> &
  React.ComponentProps<"div"> & {
    value: string
    inset?: boolean
    disabled?: boolean
  }) {
  const { setOpen, value: groupValue, onValueChange } = useDropdownMenuContext()
  const checked = groupValue === value

  const handleClick = () => {
    if (disabled) return
    onValueChange?.(value)
    setOpen(false)
  }

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        role: "menuitemradio",
        "aria-checked": checked,
        tabIndex: disabled ? -1 : 0,
        "aria-disabled": disabled,
        className: cn(dropdownMenuItemVariants({ inset }), className),
        onClick: handleClick,
        onKeyDown: (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault()
            handleClick()
          }
        },
      },
      props
    ),
    render: (
      <>
        <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
          {checked && <CheckIcon className="h-4 w-4" />}
        </span>
        {typeof render === "function" ? render({ checked }) : render}
      </>
    ),
    state: { slot: "dropdown-menu-radio-item", checked, disabled, inset },
  })
}

function DropdownMenuSub({
  className,
  render,
  ...props
}: useRender.ComponentProps<"div"> & React.ComponentProps<"div">) {
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        className: cn("z-50 min-w-[8rem] overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-md", className),
      },
      props
    ),
    render,
    state: { slot: "dropdown-menu-sub" },
  })
}

function DropdownMenuSubTrigger({
  inset = true,
  disabled = false,
  className,
  render,
  ...props
}: useRender.ComponentProps<"div"> &
  React.ComponentProps<"div"> & {
    inset?: boolean
    disabled?: boolean
  }) {
  const { setOpen } = useDropdownMenuContext()

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        role: "menuitem",
        "aria-haspopup": "menu",
        tabIndex: disabled ? -1 : 0,
        "aria-disabled": disabled,
        className: cn(dropdownMenuItemVariants({ inset }), className),
        onClick: () => {
          if (disabled) return
        },
      },
      props
    ),
    render: (
      <>
        {typeof render === "function" ? render({ open: false }) : render}
        <ChevronRightIcon className="ml-auto h-4 w-4" />
      </>
    ),
    state: { slot: "dropdown-menu-sub-trigger", disabled, inset },
  })
}

function DropdownMenuSubContent({
  side = "right",
  align = "center",
  sideOffset = 4,
  alignOffset = 0,
  className,
  render,
  ...props
}: useRender.ComponentProps<"div"> &
  React.ComponentProps<"div"> & {
    side?: DropdownMenuSide
    align?: DropdownMenuAlign
    sideOffset?: number
    alignOffset?: number
  }) {
  const { open, setOpen, triggerId, contentId } = useDropdownMenuContext()

  return (
    <Portal>
      <FocusScope>
        <ClickAwayListener onClickAway={() => setOpen(false)}>
          <Transition show={open} asChild>
            <div
              data-slot="dropdown-menu-sub-content"
              data-side={side}
              data-align={align}
              role="menu"
              "aria-labelledby": triggerId
              tabIndex={-1}
              className={cn(dropdownMenuContentVariants({ side }), className)}
              style={{
                "--side-offset": `${sideOffset}px`,
                "--align-offset": `${alignOffset}px`,
              } as React.CSSProperties}
              {...props}
            >
              {typeof render === "function" ? render({ open }) : render}
            </div>
          </Transition>
        </ClickAwayListener>
      </FocusScope>
    </Portal>
  )
}

export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
}