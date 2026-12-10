import { ChatCircleIcon } from "@phosphor-icons/react";
import { SUGGESTIONS } from "@/app/Chat/constants";

interface EmptyStateProps {
  onUse: (text: string) => void;
}

export function EmptyState({ onUse }: EmptyStateProps) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4">
      <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 pt-12 text-center">
        <div className="flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <ChatCircleIcon className="size-6" aria-hidden />
        </div>
        <div>
          <h2 className="text-3xl font-bold tracking-tight">How can I help today?</h2>
          <p className="mt-2 text-muted-foreground">
            Ask a question, paste some text, or attach a PDF.
          </p>
        </div>
        <div className="grid w-full grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-3 text-left">
          {SUGGESTIONS.map(({ label, text }) => (
            <button
              key={label}
              type="button"
              onClick={() => onUse(text)}
              className="flex flex-col gap-1 rounded-xl bg-card p-3 text-left ring-1 ring-foreground/10 hover:ring-foreground"
            >
              <span className="font-medium">{label}</span>
              <span className="text-muted-foreground">{text}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
