import { localInput } from "@/containers/DateTimePicker/service";
import dayjs from "@/lib/dayjs";
import type { ExpiryChoice } from "./models";

export const inAWeek = () => localInput(dayjs().add(7, "day"));

export const expiryOf = (choice: ExpiryChoice, custom: string) =>
  (choice === "custom" ? dayjs(custom) : dayjs().add(Number(choice), "day")).toISOString();
