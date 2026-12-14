import { useEffect } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { Chat } from "@/api/chat/models";
import { useAuthStore } from "@/hooks/useAuthStore";
import { API_URL, refreshAccessToken } from "@/lib/http";
import { syncClient } from "@/lib/sync/client";
import type { ChatNotice, HubMessage, Relay } from "@/lib/sync/models";
import { scopeOf } from "@/lib/sync/token";
import { CHATS_KEY, chatKey, editChatList, refreshChatList } from "@/queries/chat/service";
import { LIMITS_KEY } from "@/queries/usage/service";
import { applyRelay, dropRelayed, isReceivingHere, markRelayed } from "@/utilities/chatSync";

function onNotice(queryClient: QueryClient, { type, conversationId: id }: ChatNotice) {
  if (type === "deleted" && id) {
    editChatList(queryClient, (chats) => chats.filter((chat) => chat.id !== id));
  }
  refreshChatList(queryClient, id);
  if (!id || isReceivingHere(id)) return;
  // a reply in another window uses up the same limits; several notices make one read
  void queryClient.invalidateQueries({ queryKey: LIMITS_KEY }, { cancelRefetch: false });
  // a deleted chat must leave the screen: reading it again says it is not there
  if (type === "deleted") void queryClient.resetQueries({ queryKey: chatKey(id) });
  else void queryClient.invalidateQueries({ queryKey: chatKey(id) });
}

function onRelay(queryClient: QueryClient, relay: Relay) {
  const { chatId } = relay;
  if (isReceivingHere(chatId)) return;
  const key = chatKey(chatId);
  const chat = queryClient.getQueryData<Chat>(key);

  if (relay.kind === "end") {
    dropRelayed(relay.replyId);
    const reply = chat?.messages.find((message) => message.id === relay.replyId);
    if (reply?.status === "running") void queryClient.invalidateQueries({ queryKey: key });
    return;
  }

  // a chat this tab never read is read when it is opened
  if (!chat) return;
  const next = applyRelay(chat, relay);
  if (!next) {
    // asked again by every word: one read at a time
    void queryClient.invalidateQueries({ queryKey: key }, { cancelRefetch: false });
    return;
  }
  markRelayed(relay.messages[relay.messages.length - 1].id);
  queryClient.setQueryData<Chat>(key, next);
}

/**
 * Keeps the chats of this tab in step with the other windows of the account: the server says what changed
 * (on any device), and tabs of this browser pass on the reply they are receiving. Mount it once, signed in.
 */
export function useChatSync() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const client = syncClient();
    const tokens = () => useAuthStore.getState().tokens;
    let scope: string | null = null;

    function join() {
      const token = tokens()?.accessToken;
      const next = scopeOf(token);
      // another account in this tab: what is on screen belongs to the one before
      if (scope && next && scope !== next) void queryClient.resetQueries({ queryKey: CHATS_KEY });
      scope = next;
      client.post(
        next && token ? { type: "join", scope: next, token, apiUrl: API_URL } : { type: "leave" },
      );
    }

    function hear(message: HubMessage) {
      // checked here too: a message can be on its way while this tab changes account
      if (message.scope !== scopeOf(tokens()?.accessToken)) return;
      if (message.type === "notice") onNotice(queryClient, message.notice);
      else if (message.type === "relay") onRelay(queryClient, message.relay);
      else if (message.type === "reconnected") {
        // the replies this tab is receiving are left alone by the chat query itself
        void queryClient.invalidateQueries({ queryKey: CHATS_KEY });
      } else if (tokens()?.accessToken !== message.token) {
        join();
      } else if (!useAuthStore.getState().impersonation) {
        // the new pair reaches join() through the store; an impersonation has no refresh
        void refreshAccessToken(message.token).catch(() => {});
      }
    }

    const stopListening = client.listen(hear);
    const stopWatching = useAuthStore.subscribe((state, previous) => {
      if (state.tokens?.accessToken !== previous.tokens?.accessToken) join();
    });
    join();

    return () => {
      stopListening();
      stopWatching();
      client.post({ type: "leave" });
    };
  }, [queryClient]);
}
