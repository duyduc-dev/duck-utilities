import { useMutation, useQueryClient } from "@tanstack/react-query";
import { uploadAvatar } from "@/api/auth";
import { currentUserQuery } from "../authUser";

/** The answer is the user as it now is, so every place showing the photo follows at once. */
export function useUploadAvatar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: uploadAvatar,
    onSuccess: (user) => queryClient.setQueryData(currentUserQuery.queryKey, user),
  });
}
