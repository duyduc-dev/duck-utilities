import { useQuery } from "@tanstack/react-query";
import { listClaudeAgents } from "@/api/admin";
import { CLAUDE_AGENTS_KEY, SERVER_REFRESH_MS } from "../service";

export const useClaudeAgents = () =>
  useQuery({
    queryKey: CLAUDE_AGENTS_KEY,
    queryFn: listClaudeAgents,
    refetchInterval: SERVER_REFRESH_MS,
    refetchOnWindowFocus: "always",
  });
