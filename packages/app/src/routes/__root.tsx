import { Outlet, createRootRoute } from "@tanstack/react-router";
import { ModalRoot } from "@/containers/ModalRoot";

export const Route = createRootRoute({
  component: () => (
    <>
      <Outlet />
      <ModalRoot />
    </>
  ),
});
