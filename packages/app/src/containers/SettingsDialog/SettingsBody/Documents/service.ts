import dayjs from "@/lib/dayjs";
import { formatDate } from "@/utilities/date";

/** "Jul 13", with the year once it is not this one. */
export function updatedOn(iso: string, language: string, now = dayjs()) {
  return formatDate(iso, now.isSame(iso, "year") ? "day" : "date", language);
}
