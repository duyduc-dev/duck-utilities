import { useMutation } from "@tanstack/react-query";
import { uploadAttachment } from "@/api/chat";

export const useUploadAttachment = () => useMutation({ mutationFn: uploadAttachment });
