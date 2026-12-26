import { Link } from "@tanstack/react-router";
import { ChatCircleIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Popover, PopoverContent, PopoverTrigger } from "@duckutils/ui-kit/components/Popover";
import { useArtifactChats } from "@/queries/artifacts/chats";
import { useT } from "@/i18n";
import { chatTitle, relativeTime } from "@/utilities/chat";

interface ArtifactChatsProps {
  artifactId: string;
}

/** "Used in 3 chats", with the chats listed in a popover. Nothing is shown while none uses it. */
export function ArtifactChats({ artifactId }: ArtifactChatsProps) {
  const { t, language } = useT();
  const { data: chats } = useArtifactChats(artifactId);

  if (!chats || chats.length === 0) return null;

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="ghost" size="sm">
            <ChatCircleIcon aria-hidden />
            {t("artifacts:usedIn", { count: chats.length })}
          </Button>
        }
      />
      <PopoverContent align="end" className="flex w-72 flex-col gap-0.5 p-1">
        {chats.map((chat) => (
          <Link
            key={chat.id}
            to="/chat"
            search={{ id: chat.id }}
            className="flex items-center justify-between gap-3 rounded-md px-2 py-1.5 outline-none hover:bg-muted focus-visible:bg-muted"
          >
            <span className="truncate">{chatTitle(chat.title, t)}</span>
            <span className="shrink-0 text-[11px] text-muted-foreground">
              {relativeTime(chat.linkedAt, t, language)}
            </span>
          </Link>
        ))}
      </PopoverContent>
    </Popover>
  );
}
