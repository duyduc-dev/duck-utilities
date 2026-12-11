import { useRef, useState } from "react";
import type { EditorDocument } from "@/containers/ArtifactEditor/models";
import { useSaveArtifact } from "@/queries/artifacts/save";
import type { SaveStatus } from "../models";
import { runSave } from "../service";

/**
 * Saves the documents the editor hands over, one request at a time. While a save runs, only the newest document
 * waits: it goes out when the running one is done. A save that lost against another writer stops everything,
 * because sending more would only overwrite their work.
 */
export function useAutosave(id: string, version: number) {
  const mutation = useSaveArtifact();
  const [status, setStatus] = useState<SaveStatus>("idle");
  const expectedVersion = useRef(version);
  const pending = useRef<EditorDocument | null>(null);
  const running = useRef(false);
  const stopped = useRef(false);

  async function flush() {
    if (running.current) return;
    running.current = true;
    while (pending.current && !stopped.current) {
      const document = pending.current;
      pending.current = null;
      setStatus("saving");
      const result = await runSave(() =>
        mutation.mutateAsync({ id, ...document, expectedVersion: expectedVersion.current }),
      );
      if (result.kind === "saved") {
        expectedVersion.current = result.version;
        setStatus("saved");
      } else if (result.kind === "conflict") {
        stopped.current = true;
        setStatus("conflict");
      } else {
        // keep the document for the retry, unless a newer one is already waiting
        if (!pending.current) pending.current = document;
        setStatus("error");
        break;
      }
    }
    running.current = false;
  }

  function save(document: EditorDocument) {
    pending.current = document;
    void flush();
  }

  function retry() {
    void flush();
  }

  return { status, save, retry };
}
