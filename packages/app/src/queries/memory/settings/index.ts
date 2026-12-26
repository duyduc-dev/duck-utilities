import { useQuery } from "@tanstack/react-query";
import { getMemorySettings } from "@/api/memory";
import { SETTINGS_KEY } from "../service";

// read again each time: another device may have changed it
export const useMemorySettings = () =>
  useQuery({ queryKey: SETTINGS_KEY, queryFn: getMemorySettings, staleTime: 0 });
