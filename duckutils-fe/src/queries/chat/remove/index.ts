import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteChat } from "@/api/chat";
import { chatKey, LIST_KEY } from "../service";

export function useDeleteChat() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteChat,
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: chatKey(id) });
      void queryClient.invalidateQueries({ queryKey: LIST_KEY });
    },
  });
}
