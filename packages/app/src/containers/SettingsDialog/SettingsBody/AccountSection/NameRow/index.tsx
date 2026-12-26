import { useState, type SubmitEvent } from "react";
import type { User } from "@/api/auth/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Input } from "@duckutils/ui-kit/components/Input";
import { useT } from "@/i18n";
import { useUpdateProfile } from "@/queries/auth/update-profile";
import { messageText } from "@/utilities/message";
import { SettingRow } from "@/containers/SettingsDialog/SettingRow";

/** The first and last name, saved together. */
export function NameRow({ user }: { user: User }) {
  const { t } = useT();
  const update = useUpdateProfile();
  const [firstName, setFirstName] = useState(user.firstName ?? "");
  const [lastName, setLastName] = useState(user.lastName ?? "");
  const changed =
    firstName.trim() !== (user.firstName ?? "") || lastName.trim() !== (user.lastName ?? "");

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    update.mutate(
      { firstName: firstName.trim(), lastName: lastName.trim() },
      {
        onSuccess: (saved) => {
          setFirstName(saved.firstName ?? "");
          setLastName(saved.lastName ?? "");
        },
      },
    );
  }

  return (
    <SettingRow label={t("settings:account.name")} hint={t("settings:account.nameHint")}>
      <form onSubmit={handleSubmit} className="flex flex-wrap items-center justify-end gap-2">
        <Input
          aria-label={t("settings:account.firstName")}
          placeholder={t("settings:account.firstName")}
          autoComplete="given-name"
          maxLength={100}
          value={firstName}
          onChange={(event) => setFirstName(event.target.value)}
          className="w-32"
        />
        <Input
          aria-label={t("settings:account.lastName")}
          placeholder={t("settings:account.lastName")}
          autoComplete="family-name"
          maxLength={100}
          value={lastName}
          onChange={(event) => setLastName(event.target.value)}
          className="w-32"
        />
        <Button type="submit" size="sm" disabled={!changed || update.isPending}>
          {t("settings:account.save")}
        </Button>
        {update.isError ? (
          <p role="alert" className="w-full text-right text-destructive">
            {messageText(update.error.message, t)}
          </p>
        ) : null}
        {update.isSuccess && !changed ? (
          <p role="status" className="w-full text-right text-muted-foreground">
            {t("settings:account.saved")}
          </p>
        ) : null}
      </form>
    </SettingRow>
  );
}
