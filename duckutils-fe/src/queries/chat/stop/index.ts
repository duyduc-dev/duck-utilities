import { useMutation } from "@tanstack/react-query";
import { stopChat } from "@/api/chat";

export const useStopChat = () => useMutation({ mutationFn: stopChat });
