import { ArrowUpIcon, GlobeIcon } from "@phosphor-icons/react";
import { useState, type KeyboardEvent } from "react";
import { useCurrentTab } from "../hooks/useCurrentTab.ts";

interface ComposerProps {
  busy: boolean;
  onSend: (text: string) => void;
}

export function Composer({ busy, onSend }: ComposerProps) {
  const [text, setText] = useState("");
  const tab = useCurrentTab();
  const canSend = !busy && text.trim() !== "";

  function handleSend() {
    if (!canSend) return;
    onSend(text.trim());
    setText("");
  }

  function handleKey(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    handleSend();
  }

  return (
    <div className="flex shrink-0 flex-col gap-2 px-3 pb-3">
      <div className="glass rounded-[30px] focus-within:ring-2 focus-within:ring-ring/30">
        <textarea
          aria-label="Message"
          rows={1}
          placeholder="Ask DuckAI…"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={handleKey}
          className="max-h-48 min-h-11 w-full resize-none bg-transparent px-4 pt-3 pb-2 text-[0.9375rem] leading-6 outline-none [field-sizing:content]"
        />
        <div className="flex items-center justify-between gap-2 py-2 pr-2 pl-3">
          <p className="flex min-w-0 items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-sm" title={tab}>
            <GlobeIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">{tab || "No tab"}</span>
          </p>
          <button
            type="button"
            aria-label="Send"
            disabled={!canSend}
            onClick={handleSend}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground outline-none hover:bg-primary/80 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
          >
            <ArrowUpIcon aria-hidden className="size-4" />
          </button>
        </div>
      </div>
      <p className="text-center text-sm text-muted-foreground">Check the page before you act on it.</p>
    </div>
  );
}
