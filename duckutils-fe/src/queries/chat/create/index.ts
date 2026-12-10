import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createChat } from "@/api/chat";
import type { Chat } from "@/api/chat/models";
import { chatKey, LIST_KEY } from "../service";

export function useCreateChat() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createChat,
    onSuccess: (chat) => {
      // Seeded, so opening the new chat does not fetch it before the first message exists.
      queryClient.setQueryData<Chat>(chatKey(chat.id), {
        id: chat.id,
        title: chat.title,
        messages: [],
      });
      void queryClient.invalidateQueries({ queryKey: LIST_KEY });
    },
  });
}
