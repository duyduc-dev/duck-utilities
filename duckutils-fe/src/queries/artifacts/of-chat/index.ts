import { useQuery } from "@tanstack/react-query";
import { listChatArtifacts } from "@/api/artifacts";
import { chatArtifactsKey } from "../service";

export const useChatArtifacts = (chatId: string | undefined) =>
  useQuery({
    queryKey: chatArtifactsKey(chatId ?? ""),
    queryFn: () => listChatArtifacts(chatId as string),
    enabled: !!chatId,
    // a message sent in the chat links more documents to it, so refetch on mount
    staleTime: 0,
  });
