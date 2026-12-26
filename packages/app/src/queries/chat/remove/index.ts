import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteChat } from "@/api/chat";
import { deleteChatCards } from "@/lib/browser/cardStore";
import { chatKey, editChatList, refreshChatList } from "../service";

export function useDeleteChat() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteChat,
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: chatKey(id) });
      // the cards kept in this browser for its replies go too
      void deleteChatCards(id);
      editChatList(queryClient, (chats) => chats.filter((chat) => chat.id !== id));
      refreshChatList(queryClient);
    },
  });
}
