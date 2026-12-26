import { CheckIcon, CopyIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useAuthStore } from "@/hooks/useAuthStore";
import { useCopy } from "@/hooks/useCopy";
import { useT } from "@/i18n";
import { useCurrentUser } from "@/queries/auth/authUser";
import { messageText } from "@/utilities/message";
import type { Shows } from "@/containers/SettingsDialog/models";
import { SettingRow } from "@/containers/SettingsDialog/SettingRow";
import { AvatarRow } from "./AvatarRow";
import { LogoutAllRow } from "./LogoutAllRow";
import { NameRow } from "./NameRow";

export function AccountSection({ shows }: { shows: Shows }) {
  const { t } = useT();
  const user = useCurrentUser();
  const id = useCopy();
  // an admin signed in as someone must not end that person's sessions
  const impersonating = useAuthStore((state) => !!state.impersonation);

  if (user.isPending) {
    return <Skeleton className="my-4 h-40 w-full" aria-label={t("settings:loading")} />;
  }
  // a later fetch that fails leaves what is shown, and what is being typed, alone
  if (!user.data) {
    return (
      <div role="alert" className="flex items-center justify-between gap-2 py-4">
        <span className="text-destructive">
          {messageText(user.error?.message ?? "errors:other", t)}
        </span>
        <Button variant="outline" size="sm" onClick={() => void user.refetch()}>
          {t("common:actions.tryAgain")}
        </Button>
      </div>
    );
  }

  return (
    <>
      {shows("settings:account.avatar") ? <AvatarRow user={user.data} /> : null}
      {shows("settings:account.name") ||
      shows("settings:account.firstName") ||
      shows("settings:account.lastName") ? (
        <NameRow key={user.data.id} user={user.data} />
      ) : null}
      {shows("settings:account.email") ? (
        <SettingRow label={t("settings:account.email")} hint={t("settings:account.emailHint")}>
          <span className="break-all">{user.data.email}</span>
        </SettingRow>
      ) : null}
      {shows("settings:account.userId") ? (
        <SettingRow label={t("settings:account.userId")} hint={t("settings:account.userIdHint")}>
          <code className="break-all">{user.data.id}</code>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={id.copied ? t("common:actions.copied") : t("settings:account.copyId")}
            onClick={() => id.copy(user.data.id)}
          >
            {id.copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
          </Button>
        </SettingRow>
      ) : null}
      {!impersonating && shows("settings:account.logoutAll") ? <LogoutAllRow /> : null}
    </>
  );
}
