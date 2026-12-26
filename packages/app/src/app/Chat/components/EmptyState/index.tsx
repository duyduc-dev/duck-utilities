import { Logo } from "@duckutils/ui-kit/components/Logo";
import { SUGGESTIONS } from "@/app/Chat/constants";
import { useT } from "@/i18n";

/** What a chat with no messages says, above the box where the first message is typed. */
export function EmptyHeading() {
  const { t } = useT();
  return (
    <div className="flex flex-col items-center gap-4 px-4 pb-6 text-center">
      <div className="flex size-14 items-center justify-center rounded-full bg-ink text-ink-foreground shadow-glass">
        <Logo className="size-9" />
      </div>
      <div>
        <h2 className="text-[28px]/9 font-semibold tracking-[-0.02em]">{t("chat:empty.title")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("chat:empty.hint")}</p>
      </div>
    </div>
  );
}

interface EmptySuggestionsProps {
  onUse: (text: string) => void;
}

/** Ideas to start from, below the box. */
export function EmptySuggestions({ onUse }: EmptySuggestionsProps) {
  const { t } = useT();
  return (
    <div className="mx-auto grid w-full max-w-2xl grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-2 px-4 pb-4 text-left">
      {SUGGESTIONS.map((id) => {
        const text = t(`chat:suggestions.${id}.text`);
        return (
          <button
            key={id}
            type="button"
            onClick={() => onUse(text)}
            className="flex flex-col gap-0.5 rounded-2xl border border-edge bg-card p-3 text-left text-sm shadow-[var(--highlight)] transition-colors duration-120 ease-calm hover:bg-glass-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="font-medium">{t(`chat:suggestions.${id}.label`)}</span>
            <span className="text-muted-foreground">{text}</span>
          </button>
        );
      })}
    </div>
  );
}
