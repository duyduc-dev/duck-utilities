import type { Shows } from "@/containers/SettingsDialog/models";
import { LimitsBlock } from "./LimitsBlock";
import { RecentUsage } from "./RecentUsage";

export function UsageSection({ shows }: { shows: Shows }) {
  return (
    <>
      <LimitsBlock shows={shows} />
      <RecentUsage shows={shows} />
    </>
  );
}
