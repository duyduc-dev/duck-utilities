import { useQuery } from "@tanstack/react-query";
import { listSuggestions } from "@/api/memory";
import { SUGGESTIONS_KEY } from "../service";

export const useSuggestions = () =>
  useQuery({ queryKey: SUGGESTIONS_KEY, queryFn: listSuggestions, staleTime: 0 });
