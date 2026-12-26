import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateProfile } from "@/api/auth";
import { currentUserQuery } from "../authUser";

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateProfile,
    onSuccess: (user) => queryClient.setQueryData(currentUserQuery.queryKey, user),
  });
}
