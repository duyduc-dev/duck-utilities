import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteAttachment, importChats, uploadAttachment } from "@/api/chat";
import { LIST_KEY } from "../service";

/** One batch of an import. The chat list is read again after each, so what arrived shows at once. */
export function useImportChats() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: importChats,
    onSettled: () => void queryClient.invalidateQueries({ queryKey: LIST_KEY }),
  });
}

/** The files added to an import: uploaded before their chat, and removed if the chat does not arrive. */
export function useImportAttachments() {
  const upload = useMutation({ mutationFn: (file: File) => uploadAttachment({ file }) });
  const remove = useMutation({ mutationFn: deleteAttachment });
  return { upload: upload.mutateAsync, remove: remove.mutateAsync };
}
