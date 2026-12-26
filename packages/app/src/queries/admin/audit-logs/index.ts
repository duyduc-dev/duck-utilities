import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { listAuditLogs } from "@/api/admin";
import type { AuditFilter } from "@/api/admin/models";
import { ADMIN_KEY } from "../service";

export const useAuditLogs = (filter: AuditFilter) =>
  useQuery({
    queryKey: [...ADMIN_KEY, "audit", filter],
    queryFn: () => listAuditLogs(filter),
    placeholderData: keepPreviousData,
    // reading a conversation adds a row, so the list is never reused
    staleTime: 0,
  });
