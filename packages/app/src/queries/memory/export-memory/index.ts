import { useMutation } from "@tanstack/react-query";
import { exportMemory } from "@/api/memory";
import { saveBlob } from "@/utilities/jobs";

export const useExportMemory = () =>
  useMutation({
    mutationFn: exportMemory,
    onSuccess: ({ blob, fileName }) => saveBlob(blob, fileName ?? "memory.zip"),
  });
