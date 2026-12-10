import { AssistantCard } from "@/app/Dashboard/components/AssistantCard";
import { RecentChats } from "@/app/Dashboard/components/RecentChats";
import { ToolsSection } from "@/app/Dashboard/components/ToolsSection";
import { useCurrentUser } from "@/queries/auth/authUser";

export function DashboardPage() {
  const { data: user } = useCurrentUser();
  const name = user?.firstName?.trim() || user?.email;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 p-4 lg:p-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">
          {name ? `Welcome back, ${name}` : "Welcome back"}
        </h1>
        <p className="text-muted-foreground">Ask the assistant, or pick a tool to get started.</p>
      </div>
      <AssistantCard />
      <ToolsSection />
      <RecentChats />
    </div>
  );
}
