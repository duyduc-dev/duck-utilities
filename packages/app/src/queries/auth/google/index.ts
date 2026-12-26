import { useMutation } from "@tanstack/react-query";
import { loginWithGoogle } from "@/api/auth";

export const useGoogleLogin = () => useMutation({ mutationFn: loginWithGoogle, gcTime: 0 });
