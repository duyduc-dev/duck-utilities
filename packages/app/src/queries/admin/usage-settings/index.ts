import { useQuery } from "@tanstack/react-query";
import { getUsageSettings } from "@/api/admin";
import { USAGE_SETTINGS_KEY } from "../service";

export const useUsageSettings = () =>
  useQuery({ queryKey: USAGE_SETTINGS_KEY, queryFn: getUsageSettings });
