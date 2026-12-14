import type { Shows } from "../models";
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
