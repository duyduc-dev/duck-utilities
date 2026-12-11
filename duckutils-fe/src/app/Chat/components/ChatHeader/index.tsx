import { ShareNetworkIcon, StackIcon } from "@phosphor-icons/react";
import { Button } from "@/components/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/DropdownMenu";

interface ChatHeaderProps {
  title: string;
  /** Opens the list to choose the document to open beside the chat. */
  onChooseArtifact: () => void;
}

export function ChatHeader({ title, onChooseArtifact }: ChatHeaderProps) {
  return (
    <div className="flex min-h-12 shrink-0 items-center justify-between gap-2 border-b px-4">
      <h1 className="truncate text-sm font-medium">{title}</h1>
      <div className="flex shrink-0 items-center gap-2">
        <Button variant="outline" onClick={onChooseArtifact}>
          <StackIcon aria-hidden />
          Documents
        </Button>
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
    </div>
  );
}
