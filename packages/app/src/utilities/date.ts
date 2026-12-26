// i18n-ignore-file: the strings here are date patterns, not words
import type { ConfigType } from "dayjs";
import dayjs from "@/lib/dayjs";
import type { DatePattern } from "@/utilities/models";

const PATTERNS: Record<"en" | "vi", Record<DatePattern, string>> = {
  en: {
    time: "hh:mm A",
    day: "MMM D",
    date: "MMM D, YYYY",
    weekdayDay: "ddd, MMM D",
    weekdayDate: "ddd, MMM D, YYYY",
    full: "dddd, MMMM D, YYYY [at] hh:mm:ss A",
    numeric: "M/D/YYYY",
    numericTime: "M/D/YYYY, h:mm:ss A",
  },
  vi: {
    time: "HH:mm",
    day: "D MMM",
    date: "D MMM, YYYY",
    weekdayDay: "ddd, D MMM",
    weekdayDate: "ddd, D MMM, YYYY",
    full: "dddd, D MMMM, YYYY [lúc] HH:mm:ss",
    numeric: "D/M/YYYY",
    numericTime: "HH:mm:ss D/M/YYYY",
  },
};

/** The app's language as the date library knows it. */
export const dateLocale = (language: string) => (language.startsWith("vi") ? "vi" : "en");

export const usesHalfDays = (language: string) => PATTERNS[dateLocale(language)].time.includes("A");

export function formatDate(value: ConfigType, pattern: DatePattern, language: string): string {
  const locale = dateLocale(language);
  return dayjs(value).locale(locale).format(PATTERNS[locale][pattern]);
}
