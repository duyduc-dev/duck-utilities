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
      <div className="rounded-xl border bg-card focus-within:ring-2 focus-within:ring-ring/50">
        <textarea
          aria-label="Message"
          rows={1}
          placeholder="Ask DuckUtils…"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={handleKey}
          className="max-h-48 min-h-[42px] w-full resize-none bg-transparent px-3 py-2.5 leading-5 outline-none [field-sizing:content]"
        />
        <div className="flex items-center justify-between gap-2 px-2 pb-2">
          <p className="flex min-w-0 items-center gap-1.5 rounded-lg bg-muted px-2 py-1" title={tab}>
            <GlobeIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">{tab || "No tab"}</span>
          </p>
          <button
            type="button"
            aria-label="Send"
            disabled={!canSend}
            onClick={handleSend}
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground outline-none hover:bg-primary/80 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
          >
            <ArrowUpIcon aria-hidden className="size-4" />
          </button>
        </div>
      </div>
      <p className="text-center text-muted-foreground">Check the page before you act on it.</p>
    </div>
  );
}
