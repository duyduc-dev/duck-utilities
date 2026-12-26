import { DotsThreeIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@duckutils/ui-kit/components/DropdownMenu";
import { ModalId } from "@/containers/ModalRoot/models";
import { selectOpenModal } from "@/containers/ModalRoot/selectors";
import { useModalStore } from "@/hooks/useModalStore";
import { useT } from "@/i18n";
import { useRemoveReset, useRemoveResets } from "@/queries/admin/usage-change";
import { messageText } from "@/utilities/message";
import type { ResetGroup } from "@/utilities/models";

interface RemoveActionsProps {
  group: ResetGroup;
}

/** Takes one reset of a group back, or all of them after asking. */
export function RemoveActions({ group }: RemoveActionsProps) {
  const { t } = useT();
  const remove = useRemoveReset();
  const removeMany = useRemoveResets();
  const openModal = useModalStore(selectOpenModal);
  const total = group.resets.length;
  const name = t(`settings:limits.scope.${group.scope}`);

  function handleRemoveOne() {
    remove.mutate(group.resets[0].id);
  }

  function handleRemoveAll() {
    openModal(ModalId.CONFIRM, {
      title: t("admin:limits.removeAllTitle", { total, name }),
      description: t("admin:limits.removeAllBody"),
      confirmLabel: t("admin:limits.removeAll", { total }),
      destructive: true,
      onConfirm: () => removeMany.mutateAsync(group.resets.map((reset) => reset.id)),
    });
  }

  return (
    <>
      {remove.error ? (
        <span role="alert" className="text-destructive">
          {messageText(remove.error.message, t)}
        </span>
      ) : null}
      <Button variant="outline" size="sm" disabled={remove.isPending} onClick={handleRemoveOne}>
        {t(total > 1 ? "admin:limits.removeOne" : "admin:limits.remove")}
      </Button>
      {total > 1 ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="icon-sm" />}
            aria-label={t("admin:limits.more", { name })}
          >
            <DotsThreeIcon aria-hidden weight="bold" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto">
            <DropdownMenuItem variant="destructive" onClick={handleRemoveAll}>
              {t("admin:limits.removeAll", { total })}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </>
  );
}
