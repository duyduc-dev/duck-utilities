import { AssistantCard } from "@/app/Dashboard/components/AssistantCard";
import { RecentChats } from "@/app/Dashboard/components/RecentChats";
import { ToolsSection } from "@/app/Dashboard/components/ToolsSection";
import { useCurrentUser } from "@/queries/auth/authUser";
import { useT } from "@/i18n";

export function DashboardPage() {
  const { t } = useT();
  const { data: user } = useCurrentUser();
  const name = user?.firstName?.trim() || user?.email;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 p-4 lg:p-6">
      <div>
        <h1 className="text-[28px]/9 font-semibold tracking-[-0.02em]">
          {name ? t("dashboard:welcomeNamed", { name }) : t("dashboard:welcome")}
        </h1>
        <p className="text-muted-foreground">{t("dashboard:hint")}</p>
      </div>
      <AssistantCard />
      <ToolsSection />
      <RecentChats />
    </div>
  );
}
