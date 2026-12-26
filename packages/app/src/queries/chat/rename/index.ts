import { useMutation, useQueryClient } from "@tanstack/react-query";
import { renameChat } from "@/api/chat";
import type { Chat } from "@/api/chat/models";
import { chatKey, editChatList, refreshChatList } from "../service";

export function useRenameChat() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: renameChat,
    onSuccess: (_, { id, title }) => {
      queryClient.setQueryData<Chat>(chatKey(id), (chat) => chat && { ...chat, title });
      editChatList(queryClient, (chats) =>
        chats.map((chat) => (chat.id === id ? { ...chat, title } : chat)),
      );
      refreshChatList(queryClient, id);
    },
  });
}
