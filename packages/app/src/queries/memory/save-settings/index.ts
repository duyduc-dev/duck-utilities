import { useMutation, useQueryClient } from "@tanstack/react-query";
import { saveMemorySettings } from "@/api/memory";
import { SETTINGS_KEY } from "../service";

export function useSaveMemorySettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: saveMemorySettings,
    onSuccess: (settings) => queryClient.setQueryData(SETTINGS_KEY, settings),
  });
}
