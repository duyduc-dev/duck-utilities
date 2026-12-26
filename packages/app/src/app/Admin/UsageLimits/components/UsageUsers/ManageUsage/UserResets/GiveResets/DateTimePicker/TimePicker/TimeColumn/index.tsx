import { useEffect, useId, useRef } from "react";
import type { TimeChoice } from "../models";

interface TimeColumnProps {
  label: string;
  value: number;
  choices: TimeChoice[];
  /** Takes the focus when it appears. */
  autoFocus?: boolean;
  onChange: (value: number) => void;
}

/** One part of a time: radio buttons in a column that scrolls, moved through by the arrows. */
export function TimeColumn({
  label,
  value,
  choices,
  autoFocus = false,
  onChange,
}: TimeColumnProps) {
  const name = useId();
  const list = useRef<HTMLDivElement>(null);

  // opens with the chosen one in the middle; only this column scrolls, not what is around it
  useEffect(() => {
    const column = list.current;
    const input = column?.querySelector<HTMLInputElement>("input:checked");
    const chosen = input?.parentElement;
    if (autoFocus) input?.focus({ preventScroll: true });
    if (column && chosen) {
      column.scrollTop = chosen.offsetTop - (column.clientHeight - chosen.offsetHeight) / 2;
    }
  }, [autoFocus]);

  return (
    <div
      ref={list}
      role="radiogroup"
      aria-label={label}
      className="relative flex max-h-56 w-14 flex-col gap-0.5 overflow-y-auto p-0.5 [scrollbar-width:none]"
    >
      {choices.map((choice) => (
        <label
          key={choice.value}
          className="shrink-0 cursor-pointer rounded-md py-1.5 text-center tabular-nums hover:bg-muted has-checked:bg-primary has-checked:text-primary-foreground has-disabled:pointer-events-none has-disabled:opacity-40 has-focus-visible:ring-2 has-focus-visible:ring-ring"
        >
          <input
            type="radio"
            name={name}
            value={choice.value}
            checked={choice.value === value}
            disabled={choice.disabled}
            onChange={() => onChange(choice.value)}
            className="sr-only"
          />
          {choice.label}
        </label>
      ))}
    </div>
  );
}
