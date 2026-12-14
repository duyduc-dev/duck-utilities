import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  giveResets,
  removeReset,
  removeUserLimits,
  setUsageSettings,
  setUserLimits,
} from "@/api/admin";
import { USAGE_KEY } from "@/queries/usage/service";
import { ADMIN_KEY } from "../service";

function useReadAgain() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ADMIN_KEY }),
      queryClient.invalidateQueries({ queryKey: USAGE_KEY }),
    ]);
}

/** A change to limits or resets: what the admin sees, and their own usage, are read again. */
function useUsageChange<Input, Output>(change: (input: Input) => Promise<Output>) {
  return useMutation({ mutationFn: change, onSuccess: useReadAgain() });
}

/** Removes several resets, a call each: there is none for many. Read again even if some failed. */
export function useRemoveResets() {
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const results = await Promise.allSettled(ids.map(removeReset));
      const failed = results.find((result) => result.status === "rejected");
      if (failed) throw failed.reason;
    },
    onSettled: useReadAgain(),
  });
}

export const useSetUsageSettings = () => useUsageChange(setUsageSettings);
export const useSetUserLimits = () => useUsageChange(setUserLimits);
export const useRemoveUserLimits = () => useUsageChange(removeUserLimits);
export const useGiveResets = () => useUsageChange(giveResets);
export const useRemoveReset = () => useUsageChange(removeReset);
