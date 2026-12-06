"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { HelpCircleIcon } from "@phosphor-icons/react"

interface TourButtonProps {
  kind?: "home" | "editor" | "settings"
}

export function TourButton({ kind = "home" }: TourButtonProps) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="hidden md:flex"
      onClick={() => {
        console.log(`Tour ${kind} triggered`)
      }}
      aria-label={`Start ${kind} tour`}
    >
      <HelpCircleIcon className="h-4 w-4" />
    </Button>
  )
}