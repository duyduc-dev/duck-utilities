"use client"

import { Button } from "@/components/ui/button"
import { QuestionMarkIcon } from "@phosphor-icons/react"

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
      <QuestionMarkIcon className="h-4 w-4" />
    </Button>
  )
}