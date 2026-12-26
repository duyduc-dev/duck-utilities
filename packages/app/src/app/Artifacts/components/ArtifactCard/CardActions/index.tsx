import { DotsThreeIcon, PencilSimpleIcon, PushPinIcon, TrashIcon } from "@phosphor-icons/react";
import type { ArtifactSummary } from "@/api/artifacts/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@duckutils/ui-kit/components/DropdownMenu";
import { useT } from "@/i18n";

interface CardActionsProps {
  artifact: ArtifactSummary;
  isPinPending: boolean;
  onTogglePin: () => void;
  onRename: () => void;
  onDelete: () => void;
}

/** The pin and the menu beside the title; they sit above the link that covers the card. */
export function CardActions({
  artifact,
  isPinPending,
  onTogglePin,
  onRename,
  onDelete,
}: CardActionsProps) {
  const { t } = useT();

  return (
    <div className="relative z-10 flex shrink-0 items-center">
      <Button
        variant="ghost"
        size="icon-xs"
        aria-pressed={artifact.pinned}
        aria-label={t(artifact.pinned ? "artifacts:unpin" : "artifacts:pin", {
          title: artifact.title,
        })}
        disabled={isPinPending}
        onClick={onTogglePin}
      >
        <PushPinIcon aria-hidden weight={artifact.pinned ? "fill" : "regular"} />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t("chat:list.options", { title: artifact.title })}
            >
              <DotsThreeIcon aria-hidden />
            </Button>
          }
        />
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={onRename}>
            <PencilSimpleIcon />
            {t("common:actions.rename")}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={onDelete}>
            <TrashIcon />
            {t("common:actions.delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
