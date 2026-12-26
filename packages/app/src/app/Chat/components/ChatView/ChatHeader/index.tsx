import { ShareNetworkIcon, StackIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@duckutils/ui-kit/components/DropdownMenu";
import { useT } from "@/i18n";

/** The Share button is hidden until there is something to share with. */
const SHOW_SHARE: boolean = false;

interface ChatHeaderProps {
  title: string;
  /** Opens the list to choose the document to open beside the chat. */
  onChooseArtifact: () => void;
}

export function ChatHeader({ title, onChooseArtifact }: ChatHeaderProps) {
  const { t } = useT();
  return (
    <div className="flex min-h-12 shrink-0 items-center justify-between gap-2 px-4">
      <h1 className="truncate text-title font-medium">{title}</h1>
      <div className="flex shrink-0 items-center gap-2">
        <Button variant="outline" onClick={onChooseArtifact}>
          <StackIcon aria-hidden />
          {t("chat:header.documents")}
        </Button>
        {/* A placeholder: sharing is not part of version 1. */}
        {SHOW_SHARE ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant="outline">
                  <ShareNetworkIcon aria-hidden />
                  {t("chat:header.share")}
                </Button>
              }
            />
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel>{t("chat:header.shareSoon")}</DropdownMenuLabel>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    </div>
  );
}
