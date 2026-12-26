import { DotsThreeIcon, PencilSimpleIcon, TrashIcon } from "@phosphor-icons/react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@duckutils/ui-kit/components/DropdownMenu";
import { SidebarMenuAction } from "@duckutils/ui-kit/components/Sidebar";
import { useT } from "@/i18n";

interface ChatOptionsMenuProps {
  /** The chat's title as shown. */
  name: string;
  onRename: () => void;
  onDelete: () => void;
}

export function ChatOptionsMenu({ name, onRename, onDelete }: ChatOptionsMenuProps) {
  const { t } = useT();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <SidebarMenuAction showOnHover aria-label={t("chat:list.options", { title: name })}>
            <DotsThreeIcon />
          </SidebarMenuAction>
        }
      />
      <DropdownMenuContent side="right" align="start">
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
  );
}
