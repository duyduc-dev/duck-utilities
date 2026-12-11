import { useState, type FormEvent } from "react";
import { PencilSimpleIcon } from "@phosphor-icons/react";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { cn } from "@/lib/utils";

interface QuestionCardProps {
  options: string[];
  /** The user's reply once there is one: the options then stop taking clicks. */
  answer: string | undefined;
  disabled: boolean;
  onAnswer: (text: string) => void;
}

const OPTION_CLASS =
  "flex w-full items-center gap-2 rounded-xl border bg-muted/40 px-3 py-2 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60";

/** The options of a question, and always last one where the user writes an answer that is not listed. */
export function QuestionCard({ options, answer, disabled, onAnswer }: QuestionCardProps) {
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
    <div role="group" aria-label="Choose an answer" className="flex w-full max-w-md flex-col gap-1.5">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          disabled={locked}
          aria-pressed={answer === option}
          onClick={() => onAnswer(option)}
          className={cn(OPTION_CLASS, "aria-pressed:border-ring aria-pressed:bg-muted")}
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
            placeholder="Write your own answer"
            aria-label="Your own answer"
            onChange={(event) => setText(event.target.value)}
            className="h-9"
          />
          <Button type="submit" disabled={locked || !text.trim()} className="h-9">
            Send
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
          {wroteOther ? answer : "Other: write your own answer"}
        </button>
      )}
    </div>
  );
}
