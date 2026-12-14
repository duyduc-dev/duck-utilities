import { useMutation, useQueryClient } from "@tanstack/react-query";
import { removeAvatar } from "@/api/auth";
import { currentUserQuery } from "../authUser";

/** The answer is the user as it now is, so every place showing the photo follows at once. */
export function useRemoveAvatar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: removeAvatar,
    onSuccess: (user) => queryClient.setQueryData(currentUserQuery.queryKey, user),
  });
}
