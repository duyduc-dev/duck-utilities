import { localInput } from "@/app/Admin/UsageLimits/components/UsageUsers/ManageUsage/UserResets/GiveResets/DateTimePicker/service";
import dayjs from "@/lib/dayjs";
import type { ExpiryChoice } from "./models";

export const inAWeek = () => localInput(dayjs().add(7, "day"));

export const expiryOf = (choice: ExpiryChoice, custom: string) =>
  (choice === "custom" ? dayjs(custom) : dayjs().add(Number(choice), "day")).toISOString();
