import type { QueryClient } from "@tanstack/react-query";

export const SETTINGS_KEY = ["memory", "settings"];
/** The list; one document is under it with its id. */
export const DOCUMENTS_KEY = ["memory", "documents"];
export const DELETED_KEY = ["memory", "deleted"];
export const SUGGESTIONS_KEY = ["memory", "suggestions"];

export const documentKey = (id: string) => [...DOCUMENTS_KEY, id];
export const versionsKey = (id: string) => [...documentKey(id), "versions"];

/** Everything a change to the memory can touch. */
export const refreshMemory = (queryClient: QueryClient) =>
  Promise.all(
    [DOCUMENTS_KEY, DELETED_KEY, SUGGESTIONS_KEY].map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  );
