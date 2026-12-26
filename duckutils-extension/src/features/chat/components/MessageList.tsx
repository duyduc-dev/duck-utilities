import { CameraIcon, ListNumbersIcon } from "@phosphor-icons/react";
import { useEffect, useRef } from "react";
import { Logo } from "../../../components/Logo.tsx";
import type { Message } from "../types.ts";

const SUGGESTIONS = [
  { command: "screenshot", label: "Screenshot this tab", icon: CameraIcon },
  { command: "list", label: "List what I can click", icon: ListNumbersIcon },
];

interface MessageListProps {
  messages: Message[];
  busy: boolean;
  onSuggest: (command: string) => void;
}

export function MessageList({ messages, busy, onSuggest }: MessageListProps) {
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, busy]);

  if (messages.length === 0) {
    return (
      <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-y-auto px-4">
        <Logo className="size-12" />
        <p className="text-title font-semibold">What can I do on this page?</p>
        <div className="flex w-full max-w-xs flex-col gap-2">
          {SUGGESTIONS.map(({ command, label, icon: Icon }) => (
            <button
              key={command}
              type="button"
              onClick={() => onSuggest(command)}
              className="flex items-center h-10.5 gap-2 rounded-full border bg-glass px-4 text-left outline-none transition-colors hover:bg-glass-strong focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              {label}
            </button>
          ))}
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-3" aria-live="polite">
      {messages.map((message) =>
        message.role === "user" ? (
          <div
            key={message.id}
            className="max-w-[85%] self-end rounded-[22px] border bg-bubble px-3.5 py-2.5 leading-relaxed wrap-anywhere whitespace-pre-wrap"
          >
            {message.text}
          </div>
        ) : (
          <div key={message.id} className="flex flex-col gap-2 leading-relaxed">
            <p className={`whitespace-pre-wrap ${message.failed ? "text-destructive" : ""}`}>{message.text}</p>
            {message.image ? (
              <img src={message.image} alt="Screenshot of the tab" onLoad={() => end.current?.scrollIntoView({ block: "end" })} className="rounded-[20px] border bg-muted" />
            ) : null}
            {message.elements?.length ? (
              <ol className="max-h-64 overflow-y-auto rounded-[20px] border bg-glass-strong px-3 py-2">
                {message.elements.map((element, index) => (
                  <li key={index} className="flex gap-2 py-0.5">
                    <span className="w-6 shrink-0 text-right text-muted-foreground">{index + 1}</span>
                    <span className="shrink-0 text-muted-foreground">{element.tag}</span>
                    <span className="truncate">{element.label || "(no label)"}</span>
                  </li>
                ))}
              </ol>
            ) : null}
          </div>
        ),
      )}
      {busy ? <p className="animate-pulse text-muted-foreground">Working…</p> : null}
      <div ref={end} />
    </main>
  );
}
