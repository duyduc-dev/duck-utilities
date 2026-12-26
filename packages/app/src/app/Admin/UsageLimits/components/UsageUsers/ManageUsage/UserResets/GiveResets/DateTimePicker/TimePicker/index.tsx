import { useState, type KeyboardEvent, lazy, Suspense } from "react";
import { ClockIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Popover, PopoverContent, PopoverTrigger } from "@duckutils/ui-kit/components/Popover";
import { useT } from "@/i18n";
import { usesHalfDays } from "@/utilities/date";
import { hourChoices, minuteChoices, periodChoices, timeFrom, writtenTime } from "./service";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";

const TimeColumn = lazy(() =>
  import("./TimeColumn").then((module) => ({ default: module.TimeColumn })),
);

interface TimePickerProps {
  /** What the time is for, read out with it. */
  label: string;
  /** "16:08". */
  value: string;
  /** Nothing before this can be chosen. */
  min?: string;
  onChange: (value: string) => void;
}

export function TimePicker({ label, value, min = "", onChange }: TimePickerProps) {
  const { t, language } = useT();
  const [open, setOpen] = useState(false);
  const [hour, minute] = value.split(":").map(Number);
  const halfDays = usesHalfDays(language);
  const written = writtenTime(hour, minute, language);

  function handleHour(next: number) {
    onChange(timeFrom(next, minute, min));
  }

  function handleMinute(next: number) {
    onChange(timeFrom(hour, next, min));
  }

  function handlePeriod(first: number) {
    onChange(timeFrom(first + (hour % 12), minute, min));
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === "Enter") {
      event.preventDefault();
      setOpen(false);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={<Button type="button" variant="outline" />}
        aria-label={`${label}: ${written}`}
      >
        <ClockIcon aria-hidden />
        {written}
      </PopoverTrigger>
      {/* the columns arrive after the popover, and the first one takes the focus itself */}
      <PopoverContent
        align="start"
        initialFocus={false}
        onKeyDown={handleKeyDown}
        className="flex w-auto gap-1 p-1 text-xs"
      >
        <Suspense fallback={<Skeleton className="h-56 w-28" />}>
          <TimeColumn
            label={t("common:time.hour")}
            autoFocus
            value={hour}
            choices={hourChoices(hour, halfDays, min)}
            onChange={handleHour}
          />
          <TimeColumn
            label={t("common:time.minute")}
            value={minute}
            choices={minuteChoices(hour, min)}
            onChange={handleMinute}
          />
          {halfDays ? (
            <TimeColumn
              label={t("common:time.period")}
              value={hour < 12 ? 0 : 12}
              choices={periodChoices(language, min)}
              onChange={handlePeriod}
            />
          ) : null}
        </Suspense>
      </PopoverContent>
    </Popover>
  );
}
