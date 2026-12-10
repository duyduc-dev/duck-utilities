import { ChatCircleIcon } from "@phosphor-icons/react";
import { SUGGESTIONS } from "@/app/Chat/constants";

interface EmptyStateProps {
  onUse: (text: string) => void;
}

export function EmptyState({ onUse }: EmptyStateProps) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4">
      <div className="mx-auto flex max-w-2xl flex-col items-center gap-4 pt-8 text-center">
        <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <ChatCircleIcon className="size-5" aria-hidden />
        </div>
        <div>
          <h2 className="text-2xl font-bold tracking-tight">How can I help today?</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Ask a question, paste some text, or attach a PDF.
          </p>
        </div>
        <div className="grid w-full grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-2 text-left">
          {SUGGESTIONS.map(({ label, text }) => (
            <button
              key={label}
              type="button"
              onClick={() => onUse(text)}
              className="flex flex-col gap-0.5 rounded-lg bg-card p-2.5 text-left text-sm ring-1 ring-foreground/10 hover:ring-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="font-medium">{label}</span>
              <span className="text-[13px] text-muted-foreground">{text}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
