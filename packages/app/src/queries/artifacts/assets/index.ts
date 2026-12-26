import { useMutation } from "@tanstack/react-query";
import { uploadArtifactAsset } from "@/api/artifacts";

export const useUploadArtifactAsset = () => useMutation({ mutationFn: uploadArtifactAsset });
