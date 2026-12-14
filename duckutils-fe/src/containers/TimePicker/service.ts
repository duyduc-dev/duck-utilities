import dayjs from "@/lib/dayjs";
import { dateLocale, formatDate } from "@/utilities/date";
import type { TimeChoice } from "./models";

const HALF_DAY = 12;

const two = (value: number) => String(value).padStart(2, "0");

const toTime = (hour: number, minute: number) => `${two(hour)}:${two(minute)}`;

export const writtenTime = (hour: number, minute: number, language: string) =>
  formatDate(dayjs().hour(hour).minute(minute), "time", language);

const periodName = (hour: number, language: string) =>
  dayjs().hour(hour).locale(dateLocale(language)).format("A");

/** `min`, as "HH:mm", leaves out what is wholly before it; the same below. */
export function hourChoices(hour: number, halfDays: boolean, min: string): TimeChoice[] {
  const first = halfDays && hour >= HALF_DAY ? HALF_DAY : 0;
  return Array.from({ length: halfDays ? HALF_DAY : 24 }, (_, index) => ({
    value: first + index,
    label: two(halfDays ? index || HALF_DAY : index),
    disabled: toTime(first + index, 59) < min,
  }));
}

export const minuteChoices = (hour: number, min: string): TimeChoice[] =>
  Array.from({ length: 60 }, (_, minute) => ({
    value: minute,
    label: two(minute),
    disabled: toTime(hour, minute) < min,
  }));

export const periodChoices = (language: string, min: string): TimeChoice[] =>
  [0, HALF_DAY].map((first) => ({
    value: first,
    label: periodName(first, language),
    disabled: toTime(first + HALF_DAY - 1, 59) < min,
  }));

/** The time chosen, moved up to `min` where it falls before it. */
export function timeFrom(hour: number, minute: number, min: string) {
  const time = toTime(hour, minute);
  return time < min ? min : time;
}
