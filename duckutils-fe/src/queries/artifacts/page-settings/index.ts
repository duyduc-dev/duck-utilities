import { useEffect, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updatePageSettings } from "@/api/artifacts";
import type { Artifact, PageSettings } from "@/api/artifacts/models";
import { artifactKey } from "../service";

const SAVE_DELAY_MS = 600;

/**
 * Changes the page setup of a document: the screen follows at once, the server is told once the changes
 * stop (or the screen leaves the document).
 */
export function usePageSettings(id: string) {
  const queryClient = useQueryClient();
  const { mutate, isError } = useMutation({
    mutationFn: (request: { id: string; settings: PageSettings }) =>
      updatePageSettings(request.id, request.settings),
    // one save at a time, so an older one cannot arrive last
    scope: { id: "artifact-page-settings" },
  });
  const pending = useRef<{ id: string; settings: PageSettings } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const change = (settings: PageSettings) => {
    void queryClient.cancelQueries({ queryKey: artifactKey(id) });
    queryClient.setQueryData<Artifact>(
      artifactKey(id),
      (artifact) => artifact && { ...artifact, pageSettings: settings },
    );
    pending.current = { id, settings };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      pending.current = null;
      mutate({ id, settings });
    }, SAVE_DELAY_MS);
  };

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      if (pending.current) mutate(pending.current);
      pending.current = null;
    },
    [id, mutate],
  );

  return { change, failed: isError };
}
