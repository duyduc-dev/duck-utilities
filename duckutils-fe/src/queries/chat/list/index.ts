import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { listChats } from "@/api/chat";
import { listKey } from "../service";

export const useChats = (query: string) =>
  useQuery({
    queryKey: listKey(query),
    queryFn: () => listChats(query),
    placeholderData: keepPreviousData,
  });
