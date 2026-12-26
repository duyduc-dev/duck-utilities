import { formatDate } from "@/utilities/date";
import dayjs from "@/lib/dayjs";
import { useState, lazy, Suspense } from "react";
import { CalendarBlankIcon } from "@phosphor-icons/react";
import { enUS, vi, type DayPickerLocale } from "react-day-picker/locale";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Popover, PopoverContent, PopoverTrigger } from "@duckutils/ui-kit/components/Popover";
import { useT } from "@/i18n";
import { TimePicker } from "@/app/Admin/UsageLimits/components/UsageUsers/ManageUsage/UserResets/GiveResets/DateTimePicker/TimePicker";
import { localInput } from "./service";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";

const Calendar = lazy(() =>
  import("@duckutils/ui-kit/components/Calendar").then((module) => ({ default: module.Calendar })),
);

/** Month and day names, and the week's first day. */
const LOCALES: Partial<Record<string, DayPickerLocale>> = { en: enUS, vi };

interface DateTimePickerProps {
  /** What the day and the time are for, read out with them. */
  dateLabel: string;
  timeLabel: string;
  /** Local, to the minute: "2026-12-21T16:08". */
  value: string;
  /** Nothing before this can be chosen; the same form. */
  earliest?: string;
  onChange: (value: string) => void;
}

/** A day from a calendar, with a time of day beside it. */
export default function DateTimePicker({
  dateLabel,
  timeLabel,
  value,
  earliest = "",
  onChange,
}: DateTimePickerProps) {
  const { language } = useT();
  const [open, setOpen] = useState(false);
  const [date, time] = value.split("T");
  const [firstDate, firstTime = ""] = earliest.split("T");
  const first = firstDate ? dayjs(firstDate).toDate() : undefined;
  const selected = dayjs(date).toDate();
  const written = formatDate(selected, "weekdayDate", language);

  function handleSelect(day: Date) {
    onChange(`${localInput(day).split("T")[0]}T${time}`);
    setOpen(false);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={<Button type="button" variant="outline" />}
          aria-label={`${dateLabel}: ${written}`}
        >
          <CalendarBlankIcon aria-hidden />
          {written}
        </PopoverTrigger>
        {/* the calendar arrives after the popover, and focuses the chosen day itself */}
        <PopoverContent align="start" initialFocus={false} className="w-auto p-0">
          <Suspense fallback={<Skeleton className="h-72 w-60" />}>
            <Calendar
              autoFocus
              mode="single"
              required
              locale={LOCALES[language]}
              selected={selected}
              defaultMonth={selected}
              startMonth={first}
              disabled={first ? { before: first } : undefined}
              onSelect={handleSelect}
            />
          </Suspense>
        </PopoverContent>
      </Popover>
      <TimePicker
        label={timeLabel}
        value={time}
        // later today only
        min={date === firstDate ? firstTime : ""}
        onChange={(next) => onChange(`${date}T${next}`)}
      />
    </div>
  );
}
