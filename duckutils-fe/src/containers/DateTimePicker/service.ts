import type { ConfigType } from "dayjs";
import dayjs from "@/lib/dayjs";

/** A local date and time, to the minute: "2026-12-21T16:08". Now, without a value. */
export const localInput = (value?: ConfigType) => dayjs(value).format("YYYY-MM-DDTHH:mm");
