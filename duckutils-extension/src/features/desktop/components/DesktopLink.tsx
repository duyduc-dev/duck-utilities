import { useState } from "react";
import type { FormEvent } from "react";
import { bareCode, PAIR_CODE_LENGTH } from "../../../lib/desktop/messages.ts";
import { useDesktopLink } from "../hooks/useDesktopLink.ts";

const LABELS = { off: "Not connected", connecting: "Connecting…", connected: "Connected", retrying: "Waiting for DuckAI desktop…" };
const DOTS = { off: "bg-foreground/25", connecting: "bg-amber-500", connected: "bg-green-600", retrying: "bg-amber-500" };
const BUTTON = "h-8 shrink-0 rounded-full px-3 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

export function DesktopLink() {
  const { status, connect, disconnect } = useDesktopLink();
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string>();
  const error = problem ?? status.error;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const failed = await connect(code);
    setProblem(failed);
    if (!failed) setCode("");
  }

  return (
    <section aria-label="Settings" className="glass mx-3 mt-2 flex shrink-0 flex-col gap-2 rounded-3xl p-3">
      <h2 className="font-semibold">Connect to DuckAI desktop</h2>
      <p role="status" className="flex items-center gap-2">
        <span aria-hidden className={`size-2 rounded-full ${DOTS[status.state]}`} />
        {LABELS[status.state]}
      </p>
      {status.paired ? (
        <button type="button" onClick={disconnect} className={`${BUTTON} self-start bg-muted`}>Disconnect</button>
      ) : (
        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            aria-label="Pairing code"
            placeholder="Code from the app"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            className="h-8 min-w-0 flex-1 rounded-full bg-muted px-3 font-mono outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <button type="submit" disabled={bareCode(code).length !== PAIR_CODE_LENGTH || status.state === "connecting"} className={`${BUTTON} bg-foreground text-background`}>
            Connect
          </button>
        </form>
      )}
      {error && <p role="alert" className="text-red-600">{error}</p>}
    </section>
  );
}
