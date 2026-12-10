import { ShareNetworkIcon } from "@phosphor-icons/react";
import { Button } from "@/components/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/DropdownMenu";

interface ChatHeaderProps {
  title: string;
}

export function ChatHeader({ title }: ChatHeaderProps) {
  return (
    <div className="flex min-h-12 shrink-0 items-center justify-between gap-2 border-b px-4">
      <h1 className="truncate text-sm font-medium">{title}</h1>
      {/* A placeholder: sharing is not part of version 1. */}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="outline">
              <ShareNetworkIcon aria-hidden />
              Share
            </Button>
          }
        />
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel>Sharing chats is coming soon.</DropdownMenuLabel>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
