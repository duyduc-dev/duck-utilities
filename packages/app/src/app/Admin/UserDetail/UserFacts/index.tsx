import type { AdminUser, UserActivity } from "@/api/admin/models";
import { dateTime, roleLabel } from "@/app/Admin/service";
import { useT } from "@/i18n";

interface UserFactsProps {
  user: AdminUser;
  activity: UserActivity;
}

/** The account as a list of terms: status, roles, sign-in, dates and how much it has made. */
export function UserFacts({ user, activity }: UserFactsProps) {
  const { t, language } = useT();

  return (
    <dl className="grid max-w-2xl grid-cols-[auto_1fr] gap-x-6 gap-y-2">
      <dt className="text-muted-foreground">{t("admin:users.status")}</dt>
      <dd className={user.active ? "" : "text-destructive"}>
        {user.active ? t("admin:users.active") : t("admin:users.deactivated")}
      </dd>
      <dt className="text-muted-foreground">{t("admin:users.roles")}</dt>
      <dd>{user.roles.map((role) => roleLabel(role, t)).join(", ")}</dd>
      <dt className="text-muted-foreground">{t("admin:user.signIn")}</dt>
      <dd>{user.googleLinked ? "Google" : t("admin:user.password")}</dd>
      <dt className="text-muted-foreground">{t("admin:user.joined")}</dt>
      <dd>{dateTime(user.createdAt, t, language)}</dd>
      <dt className="text-muted-foreground">{t("admin:users.lastLogin")}</dt>
      <dd>{dateTime(user.lastLoginAt, t, language)}</dd>
      <dt className="text-muted-foreground">{t("admin:user.chats")}</dt>
      <dd>{activity.conversations.toLocaleString(language)}</dd>
      <dt className="text-muted-foreground">{t("admin:user.translations")}</dt>
      <dd>{activity.pdfTranslations.toLocaleString(language)}</dd>
      <dt className="text-muted-foreground">{t("jobs:conversion.title")}</dt>
      <dd>{activity.pdfToWordJobs.toLocaleString(language)}</dd>
    </dl>
  );
}
