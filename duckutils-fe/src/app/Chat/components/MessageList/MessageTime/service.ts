import dayjs from "@/lib/dayjs";
import { formatDate } from "@/utilities/date";

/** The time alone for today, with the date for any other day (and the year when it is not this one). */
export function formatShort(at: string, language: string, now = dayjs()): string {
  const time = formatDate(at, "time", language);
  if (now.isSame(at, "day")) return time;
  return `${formatDate(at, now.isSame(at, "year") ? "day" : "date", language)}, ${time}`;
}

export const formatFull = (at: string, language: string): string =>
  formatDate(at, "full", language);

/** "12s", "2m 5s", "1h 3m": whole seconds, at least one. */
export function formatDuration(milliseconds: number, language: string): string {
  const seconds = Math.max(1, Math.round(milliseconds / 1000));
  const part = (value: number, unit: "hour" | "minute" | "second") =>
    new Intl.NumberFormat(language, { style: "unit", unit, unitDisplay: "narrow" }).format(value);
  if (seconds < 60) return part(seconds, "second");
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    const rest = seconds % 60;
    return rest ? `${part(minutes, "minute")} ${part(rest, "second")}` : part(minutes, "minute");
  }
  const rest = minutes % 60;
  const hours = part(Math.floor(minutes / 60), "hour");
  return rest ? `${hours} ${part(rest, "minute")}` : hours;
}
