import { useQuery } from "@tanstack/react-query";
import { listModels } from "@/api/chat";
import { MODELS_KEY } from "../service";

export const useModels = () =>
  useQuery({ queryKey: MODELS_KEY, queryFn: listModels, staleTime: 10 * 60_000 });
