import { useMutation } from "@tanstack/react-query";
import { logoutAll } from "@/api/auth";

export const useLogoutAll = () => useMutation({ mutationFn: logoutAll });
