import { GearIcon, NotePencilIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { runCommand } from "../features/chat/api.ts";
import { Composer } from "../features/chat/components/Composer.tsx";
import { Logo } from "../components/Logo.tsx";
import { DesktopLink } from "../features/desktop/components/DesktopLink.tsx";
import { MessageList } from "../features/chat/components/MessageList.tsx";
import type { Message } from "../features/chat/types.ts";

export function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState(false);

  async function handleSend(text: string) {
    setBusy(true);
    setMessages((current) => [...current, { id: crypto.randomUUID(), role: "user", text }]);
    const reply = await runCommand(text);
    setMessages((current) => [...current, { id: crypto.randomUUID(), role: "assistant", ...reply }]);
    setBusy(false);
  }

  return (
    <div className="flex h-full flex-col">
      <header className="glass mx-3 mt-3 flex h-13 shrink-0 items-center gap-2 rounded-full pr-2.5 pl-4">
        <Logo className="size-5" />
        <h1 className="flex-1 text-title font-semibold">DuckAI</h1>
        <button
          type="button"
          aria-label="Settings"
          title="Settings"
          aria-expanded={settings}
          onClick={() => setSettings((open) => !open)}
          className="inline-flex size-8 items-center justify-center rounded-full outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
        >
          <GearIcon aria-hidden className="size-4" />
        </button>
        <button
          type="button"
          aria-label="New chat"
          title="New chat"
          disabled={busy || messages.length === 0}
          onClick={() => setMessages([])}
          className="inline-flex size-8 items-center justify-center rounded-full outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        >
          <NotePencilIcon aria-hidden className="size-4" />
        </button>
      </header>
      {settings && <DesktopLink />}
      <MessageList messages={messages} busy={busy} onSuggest={handleSend} />
      <Composer busy={busy} onSend={handleSend} />
    </div>
  );
}
