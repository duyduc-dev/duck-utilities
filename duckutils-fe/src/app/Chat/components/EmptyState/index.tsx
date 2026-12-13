import { ChatCircleIcon } from "@phosphor-icons/react";
import { SUGGESTIONS } from "@/app/Chat/constants";
import { useT } from "@/i18n";

/** What a chat with no messages says, above the box where the first message is typed. */
export function EmptyHeading() {
  const { t } = useT();
  return (
    <div className="flex flex-col items-center gap-4 px-4 pb-6 text-center">
      <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <ChatCircleIcon className="size-5" aria-hidden />
      </div>
      <div>
        <h2 className="text-2xl font-bold tracking-tight">{t("chat:empty.title")}</h2>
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
            className="flex flex-col gap-0.5 rounded-lg bg-card p-2.5 text-left text-sm ring-1 ring-foreground/10 hover:ring-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="font-medium">{t(`chat:suggestions.${id}.label`)}</span>
            <span className="text-[13px] text-muted-foreground">{text}</span>
          </button>
        );
      })}
    </div>
  );
}
