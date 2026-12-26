import { useQuery } from "@tanstack/react-query";
import { getUser, listUserChats } from "@/api/admin";
import { ONLINE_REFRESH_MS, userChatsKey, userKey } from "../service";

export const useAdminUser = (id: string) =>
  useQuery({
    queryKey: userKey(id),
    queryFn: () => getUser(id),
    refetchInterval: ONLINE_REFRESH_MS,
    refetchOnWindowFocus: "always",
  });

/** Asking for the list is written to the audit log, so it only runs when the admin asks. */
export const useAdminUserChats = (id: string, enabled: boolean) =>
  useQuery({ queryKey: userChatsKey(id), queryFn: () => listUserChats(id), enabled, staleTime: 0 });
