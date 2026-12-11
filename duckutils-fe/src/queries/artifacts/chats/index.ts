import { useQuery } from "@tanstack/react-query";
import { listArtifactChats } from "@/api/artifacts";
import { chatsKey } from "../service";

export const useArtifactChats = (id: string) =>
  useQuery({
    queryKey: chatsKey(id),
    queryFn: () => listArtifactChats(id),
    // a message sent in a chat links the document to it, so refetch on mount
    staleTime: 0,
  });
