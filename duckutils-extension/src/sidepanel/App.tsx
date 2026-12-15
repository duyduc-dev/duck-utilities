import { NotePencilIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { runCommand } from "../features/chat/api.ts";
import { Composer } from "../features/chat/components/Composer.tsx";
import { Logo } from "../components/Logo.tsx";
import { MessageList } from "../features/chat/components/MessageList.tsx";
import type { Message } from "../features/chat/types.ts";

export function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);

  async function handleSend(text: string) {
    setBusy(true);
    setMessages((current) => [...current, { id: crypto.randomUUID(), role: "user", text }]);
    const reply = await runCommand(text);
    setMessages((current) => [...current, { id: crypto.randomUUID(), role: "assistant", ...reply }]);
    setBusy(false);
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
        <Logo className="size-5" />
        <h1 className="flex-1 text-title font-semibold">DuckUtils</h1>
        <button
          type="button"
          aria-label="New chat"
          title="New chat"
          disabled={busy || messages.length === 0}
          onClick={() => setMessages([])}
          className="inline-flex size-7 items-center justify-center rounded-lg outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        >
          <NotePencilIcon aria-hidden className="size-4" />
        </button>
      </header>
      <MessageList messages={messages} busy={busy} onSuggest={handleSend} />
      <Composer busy={busy} onSend={handleSend} />
    </div>
  );
}
