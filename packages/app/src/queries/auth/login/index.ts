import { useMutation } from "@tanstack/react-query";
import { login } from "@/api/auth";

// gcTime 0: do not keep submitted passwords in the mutation cache.
export const useLogin = () => useMutation({ mutationFn: login, gcTime: 0 });
