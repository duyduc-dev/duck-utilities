import { useQuery } from "@tanstack/react-query";
import { getUserChat } from "@/api/admin";
import { chatKey } from "../service";

export const useAdminChat = (id: string) =>
  useQuery({ queryKey: chatKey(id), queryFn: () => getUserChat(id), staleTime: 0 });
