import { useMutation } from "@tanstack/react-query";
import { register } from "@/api/auth";

export const useRegister = () => useMutation({ mutationFn: register, gcTime: 0 });
