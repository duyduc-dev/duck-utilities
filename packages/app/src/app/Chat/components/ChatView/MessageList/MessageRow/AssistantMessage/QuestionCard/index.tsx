import { useState, type FormEvent } from "react";
import { PencilSimpleIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Input } from "@duckutils/ui-kit/components/Input";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { useT } from "@/i18n";

interface QuestionCardProps {
  options: string[];
  /** The user's reply once there is one: the options then stop taking clicks. */
  answer: string | undefined;
  disabled: boolean;
  onAnswer: (text: string) => void;
}

const OPTION_CLASS =
  "flex min-h-[42px] w-full items-center gap-2 rounded-[21px] border border-edge bg-card px-4 py-2 text-left text-[14px] shadow-[var(--highlight)] outline-none transition-colors duration-120 ease-calm hover:bg-glass-strong focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60";

/** The options of a question, and always last one where the user writes an answer that is not listed. */
export function QuestionCard({ options, answer, disabled, onAnswer }: QuestionCardProps) {
  const { t } = useT();
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState("");
  const answered = answer !== undefined;
  const locked = answered || disabled;
  const wroteOther = answered && !options.includes(answer);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = text.trim();
    if (trimmed) onAnswer(trimmed);
  }

  return (
    <div
      role="group"
      aria-label={t("chat:question.choose")}
      className="flex w-full max-w-xl flex-col gap-2"
    >
      {options.map((option) => (
        <button
          key={option}
          type="button"
          disabled={locked}
          aria-pressed={answer === option}
          onClick={() => onAnswer(option)}
          className={cn(OPTION_CLASS, "aria-pressed:border-ring aria-pressed:bg-glass-strong")}
        >
          {option}
        </button>
      ))}
      {writing && !answered ? (
        <form onSubmit={handleSubmit} className="flex gap-1.5">
          <Input
            autoFocus
            value={text}
            disabled={locked}
            placeholder={t("chat:question.write")}
            aria-label={t("chat:question.own")}
            onChange={(event) => setText(event.target.value)}
            className="h-9"
          />
          <Button type="submit" disabled={locked || !text.trim()} className="h-9">
            {t("common:actions.send")}
          </Button>
        </form>
      ) : (
        <button
          type="button"
          disabled={locked}
          aria-pressed={wroteOther}
          onClick={() => setWriting(true)}
          className={cn(OPTION_CLASS, "text-muted-foreground aria-pressed:border-ring")}
        >
          <PencilSimpleIcon aria-hidden className="size-4 shrink-0" />
          {wroteOther ? answer : t("chat:question.other")}
        </button>
      )}
    </div>
  );
}
