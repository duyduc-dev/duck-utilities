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

/** A change to limits or resets: what the admin sees, and their own usage, are read again. */
function useUsageChange<Input, Output>(change: (input: Input) => Promise<Output>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ADMIN_KEY }),
        queryClient.invalidateQueries({ queryKey: USAGE_KEY }),
      ]),
  });
}

export const useSetUsageSettings = () => useUsageChange(setUsageSettings);
export const useSetUserLimits = () => useUsageChange(setUserLimits);
export const useRemoveUserLimits = () => useUsageChange(removeUserLimits);
export const useGiveResets = () => useUsageChange(giveResets);
export const useRemoveReset = () => useUsageChange(removeReset);
