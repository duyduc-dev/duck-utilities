import { useMutation, useQueryClient } from "@tanstack/react-query";
import { listOlderMessages } from "@/api/chat";
import type { Chat } from "@/api/chat/models";
import { ApiError } from "@/lib/http";
import { prependOlder } from "@/utilities/chat";
import { chatKey } from "../service";

const isGone = (error: unknown) => error instanceof ApiError && error.httpStatus === 404;

/** Loads the page before the oldest message on screen, into the same cache the chat is shown from. */
export function useOlderMessages(chatId: string | undefined) {
  const queryClient = useQueryClient();
  const mutationKey = ["chat", "older", chatId];
  const mutation = useMutation({
    mutationKey,
    mutationFn: ({ id, before }: { id: string; before: string }) => listOlderMessages(id, before),
    onSuccess: (page, { id, before }) =>
      queryClient.setQueryData<Chat>(
        chatKey(id),
        (chat) => chat && prependOlder(chat, before, page),
      ),
    onError: (error, { id }) => {
      // the message to page from is gone (an edit, elsewhere): what is loaded no longer holds
      if (isGone(error)) {
        void queryClient.resetQueries({ queryKey: chatKey(id) });
      }
    },
  });
  const current = mutation.variables?.id === chatId;

  return {
    loading: current && mutation.isPending,
    failed: current && mutation.isError && !isGone(mutation.error),
    load: (before: string) => {
      // asked again by every scroll event: one at a time
      if (chatId && !queryClient.isMutating({ mutationKey })) {
        mutation.mutate({ id: chatId, before });
      }
    },
  };
}
