import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteChat } from "@/api/chat";
import { chatKey, editChatList, refreshChatList } from "../service";

export function useDeleteChat() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteChat,
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: chatKey(id) });
      editChatList(queryClient, (chats) => chats.filter((chat) => chat.id !== id));
      refreshChatList(queryClient);
    },
  });
}
