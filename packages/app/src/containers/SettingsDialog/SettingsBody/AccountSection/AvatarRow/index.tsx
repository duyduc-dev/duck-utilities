import { useState, type ChangeEvent } from "react";
import type { User } from "@/api/auth/models";
import { displayNameOf } from "@/app/Auth/service";
import { Avatar, AvatarFallback, AvatarImage } from "@duckutils/ui-kit/components/Avatar";
import { Button, buttonVariants } from "@duckutils/ui-kit/components/Button";
import { ModalId } from "@/containers/ModalRoot/models";
import { selectOpenModal } from "@/containers/ModalRoot/selectors";
import { useModalStore } from "@/hooks/useModalStore";
import { useT } from "@/i18n";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { useRemoveAvatar } from "@/queries/auth/remove-avatar";
import { AVATAR_TYPES, avatarProblem } from "@/utilities/avatar";
import { messageText, type Message } from "@/utilities/message";
import { SettingRow } from "@/containers/SettingsDialog/SettingRow";

/** The photo, and choosing another or taking it away. */
export function AvatarRow({ user }: { user: User }) {
  const { t } = useT();
  const openModal = useModalStore(selectOpenModal);
  const remove = useRemoveAvatar();
  const [problem, setProblem] = useState<Message>("");
  const { name, initials, avatarUrl } = displayNameOf(user, t("nav:user.account"));
  const error = problem || (remove.isError ? remove.error.message : "");

  function handleChoose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // allows choosing the same file again
    event.target.value = "";
    if (!file) return;
    const found = avatarProblem(file);
    setProblem(found);
    remove.reset();
    if (!found) openModal(ModalId.AVATAR_CROP, { file });
  }

  return (
    <SettingRow label={t("settings:account.avatar")} hint={t("settings:account.avatarHint")}>
      <Avatar size="lg">
        {avatarUrl && <AvatarImage src={avatarUrl} alt={name} referrerPolicy="no-referrer" />}
        <AvatarFallback>{initials}</AvatarFallback>
      </Avatar>
      <label
        className={cn(
          buttonVariants({ variant: "outline", size: "sm" }),
          "cursor-pointer has-focus-visible:ring-2 has-focus-visible:ring-ring",
        )}
      >
        {t("settings:avatar.change")}
        <input
          type="file"
          accept={AVATAR_TYPES.join(",")}
          onChange={handleChoose}
          className="sr-only"
        />
      </label>
      {avatarUrl ? (
        <Button
          variant="ghost"
          size="sm"
          disabled={remove.isPending}
          onClick={() => remove.mutate()}
        >
          {t("settings:avatar.remove")}
        </Button>
      ) : null}
      {error ? (
        <p role="alert" className="w-full text-right text-destructive">
          {messageText(error, t)}
        </p>
      ) : null}
    </SettingRow>
  );
}
