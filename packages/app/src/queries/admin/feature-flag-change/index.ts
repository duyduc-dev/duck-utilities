import { useMutation, useQueryClient } from "@tanstack/react-query";
import { setFeatureFlag } from "@/api/featureFlags";
import { ADMIN_KEY } from "../service";

export function useSetFeatureFlag() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: setFeatureFlag,
    // the change adds an audit row too, so everything of the admin is read again
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ADMIN_KEY }),
  });
}
